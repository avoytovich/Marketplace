import { neon } from '@neondatabase/serverless';
import { NextRequest, NextResponse } from 'next/server';
import { getRouteUserId } from '@/utils/route-user';

type RouteContext = { params: Promise<{ requestId: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  const { requestId: rawRequestId } = await context.params;
  const requestId = Number(rawRequestId);
  if (!Number.isSafeInteger(requestId) || requestId < 1) {
    return NextResponse.json({ message: 'Invalid need id' }, { status: 400 });
  }

  try {
    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    await sql.query(
      `UPDATE requests
       SET status = 'expired'
       WHERE request_id = $1
         AND status = 'open'
         AND needed_by < (NOW() AT TIME ZONE 'Europe/Warsaw')::date`,
      [requestId]
    );
    const rows = await sql.query(
      `SELECT r.*, u.username,
              (SELECT COUNT(*) FROM proposals p
               WHERE p.request_id = r.request_id AND p.status = 'pending')::int AS offer_count
       FROM requests r
       JOIN users u ON u.user_id = r.user_id
       WHERE r.request_id = $1`,
      [requestId]
    );
    if (!rows.length) {
      return NextResponse.json({ message: 'Need not found' }, { status: 404 });
    }

    return NextResponse.json(rows[0]);
  } catch (error) {
    console.error('Failed to fetch need:', error);
    return NextResponse.json({ message: 'Unable to load need' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const userId = getRouteUserId(request);
  if (!userId) {
    return NextResponse.json({ message: 'Authentication required' }, { status: 401 });
  }

  const { requestId: rawRequestId } = await context.params;
  const requestId = Number(rawRequestId);
  if (!Number.isSafeInteger(requestId) || requestId < 1) {
    return NextResponse.json({ message: 'Invalid need id' }, { status: 400 });
  }

  try {
    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    const rows = await sql.query(
      `UPDATE requests r
       SET status = 'done'
       WHERE r.request_id = $1
         AND r.user_id = $2
         AND r.status = 'in_progress'
         AND EXISTS (
           SELECT 1
           FROM proposals p
           JOIN transactions t ON t.proposal_id = p.proposal_id
           WHERE p.request_id = r.request_id
             AND p.status = 'accepted'
             AND t.funding_status = 'paid_out'
             AND t.payment_status = 'completed'
         )
       RETURNING r.*`,
      [requestId, userId]
    );

    if (!rows.length) {
      return NextResponse.json(
        { message: 'Only the requester can complete a paid, active need' },
        { status: 409 }
      );
    }
    return NextResponse.json(rows[0]);
  } catch (error) {
    console.error('Failed to complete need:', error);
    return NextResponse.json({ message: 'Unable to complete need' }, { status: 500 });
  }
}
