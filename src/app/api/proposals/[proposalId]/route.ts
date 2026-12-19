import { neon } from '@neondatabase/serverless';
import { NextRequest, NextResponse } from 'next/server';
import { getRouteUserId } from '@/utils/route-user';

type RouteContext = { params: Promise<{ proposalId: string }> };

export async function PATCH(request: NextRequest, context: RouteContext) {
  const requesterId = getRouteUserId(request);
  if (!requesterId) {
    return NextResponse.json({ message: 'Authentication required' }, { status: 401 });
  }

  const { proposalId: rawProposalId } = await context.params;
  const proposalId = Number(rawProposalId);
  if (!Number.isSafeInteger(proposalId) || proposalId < 1) {
    return NextResponse.json({ message: 'Invalid offer id' }, { status: 400 });
  }

  let body: { status?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: 'Invalid request body' }, { status: 400 });
  }
  if (body.status === 'accepted') {
    try {
      const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
      const rows = await sql.query(
        `WITH selected_offer AS (
           UPDATE proposals p
           SET status = 'accepted'
           FROM requests r
           WHERE p.proposal_id = $1
             AND p.request_id = r.request_id
             AND r.user_id = $2
             AND r.status = 'open'
             AND p.status = 'pending'
           RETURNING p.request_id
         )
         UPDATE proposals p
         SET status = 'rejected'
         FROM selected_offer s
         WHERE p.request_id = s.request_id
           AND p.proposal_id <> $1
           AND p.status = 'pending'
         RETURNING p.proposal_id`,
        [proposalId, requesterId]
      );
      const accepted = await sql.query(
        `UPDATE requests r
         SET status = 'in_progress'
         FROM proposals p
         WHERE p.proposal_id = $1
           AND p.request_id = r.request_id
           AND r.user_id = $2
           AND p.status = 'accepted'
         RETURNING r.request_id`,
        [proposalId, requesterId]
      );
      if (!accepted.length) {
        return NextResponse.json(
          { message: 'Only the requester can accept a pending offer on an open need' },
          { status: 409 }
        );
      }
      const selected = await sql.query(
        `SELECT * FROM proposals WHERE proposal_id = $1`,
        [proposalId]
      );
      return NextResponse.json(selected[0] || null);
    } catch (error) {
      console.error('Failed to accept offer:', error);
      return NextResponse.json({ message: 'Unable to accept offer' }, { status: 500 });
    }
  }
  if (body.status !== 'rejected') {
    return NextResponse.json({ message: 'Status must be rejected' }, { status: 400 });
  }

  try {
    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    const rows = await sql.query(
      `UPDATE proposals p
       SET status = 'rejected'
       FROM requests r
       WHERE p.proposal_id = $1
         AND p.request_id = r.request_id
         AND r.user_id = $2
         AND r.status = 'open'
         AND p.status = 'pending'
       RETURNING p.*`,
      [proposalId, requesterId]
    );

    if (!rows.length) {
      return NextResponse.json(
        { message: 'Only the requester can reject a pending offer on an open need' },
        { status: 409 }
      );
    }
    return NextResponse.json(rows[0]);
  } catch (error) {
    console.error('Failed to update offer:', error);
    return NextResponse.json({ message: 'Unable to update offer' }, { status: 500 });
  }
}
