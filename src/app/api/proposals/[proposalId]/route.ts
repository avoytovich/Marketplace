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
  if (body.status !== 'accepted' && body.status !== 'rejected') {
    return NextResponse.json({ message: 'Status must be accepted or rejected' }, { status: 400 });
  }

  try {
    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    if (body.status === 'rejected') {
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
    }

    const rows = await sql.query(
      `WITH eligible_offer AS (
         SELECT p.proposal_id, p.request_id, p.seller_id, p.price, r.user_id
         FROM proposals p
         JOIN requests r ON r.request_id = p.request_id
         WHERE p.proposal_id = $1
           AND p.status = 'pending'
           AND r.status = 'open'
           AND r.user_id = $2
         FOR UPDATE OF p, r
       ),
       selected_offer AS (
         UPDATE proposals p
         SET status = 'accepted'
         FROM eligible_offer e
         WHERE p.proposal_id = e.proposal_id
         RETURNING p.proposal_id, p.request_id, p.seller_id, p.price
       ),
       rejected_offers AS (
         UPDATE proposals p
         SET status = 'rejected'
         FROM selected_offer s
         WHERE p.request_id = s.request_id
           AND p.proposal_id <> s.proposal_id
           AND p.status = 'pending'
         RETURNING p.proposal_id
       ),
       closed_need AS (
         UPDATE requests r
         SET status = 'in_progress'
         FROM selected_offer s
         WHERE r.request_id = s.request_id
         RETURNING r.request_id
       ),
       created_transaction AS (
         INSERT INTO transactions
           (proposal_id, buyer_id, seller_id, requester_id, provider_id, amount, payment_status, created_at)
         SELECT s.proposal_id, r.user_id, s.seller_id, r.user_id, s.seller_id,
                s.price,
                'pending', NOW()
         FROM selected_offer s
         JOIN requests r ON r.request_id = s.request_id
         ON CONFLICT (proposal_id) DO NOTHING
         RETURNING transaction_id
       )
       SELECT s.proposal_id, s.request_id, s.seller_id AS provider_id,
              r.user_id AS requester_id, 'accepted' AS status
       FROM selected_offer s
       JOIN requests r ON r.request_id = s.request_id`,
      [proposalId, requesterId]
    );

    if (!rows.length) {
      return NextResponse.json(
        { message: 'Only the requester can accept a pending offer on an open need' },
        { status: 409 }
      );
    }
    return NextResponse.json(rows[0]);
  } catch (error) {
    console.error('Failed to update offer:', error);
    return NextResponse.json({ message: 'Unable to update offer' }, { status: 500 });
  }
}
