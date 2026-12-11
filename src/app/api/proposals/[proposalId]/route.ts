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
    return NextResponse.json(
      { message: 'Offers can be accepted only after PSP-confirmed payment.' },
      { status: 409 }
    );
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
