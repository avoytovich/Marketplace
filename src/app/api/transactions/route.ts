import { neon } from '@neondatabase/serverless';
import { NextRequest, NextResponse } from 'next/server';
import { getRouteUserId } from '@/utils/route-user';

export async function GET(request: NextRequest) {
  const userId = getRouteUserId(request);
  if (!userId) {
    return NextResponse.json({ message: 'Authentication required' }, { status: 401 });
  }

  try {
    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    const proposalId = request.nextUrl.searchParams.get('proposal_id');
    if (
      proposalId !== null &&
      (!Number.isSafeInteger(Number(proposalId)) || Number(proposalId) < 1)
    ) {
      return NextResponse.json({ message: 'Invalid offer id' }, { status: 400 });
    }
    const transactions = proposalId
      ? await sql.query(
          `SELECT t.*, p.price, p.estimated_time, p.message AS offer_message,
                  r.request_id, r.title AS request_title,
                  d.dispute_id, d.status AS dispute_status,
                  d.opener_user_id, d.opener_reason, d.respondent_user_id,
                  d.respondent_response, d.response_deadline_at
           FROM transactions t
           JOIN proposals p ON p.proposal_id = t.proposal_id
           JOIN requests r ON r.request_id = p.request_id
           LEFT JOIN payment_disputes d ON d.transaction_id = t.transaction_id
           WHERE t.proposal_id = $1
             AND (t.requester_id = $2 OR t.provider_id = $2)`,
          [Number(proposalId), userId]
        )
      : await sql.query(
          `SELECT t.*, p.price, p.estimated_time, r.request_id, r.title AS request_title,
                  d.dispute_id, d.status AS dispute_status,
                  d.opener_user_id, d.opener_reason, d.respondent_user_id,
                  d.respondent_response, d.response_deadline_at
           FROM transactions t
           JOIN proposals p ON p.proposal_id = t.proposal_id
           JOIN requests r ON r.request_id = p.request_id
           LEFT JOIN payment_disputes d ON d.transaction_id = t.transaction_id
           WHERE t.requester_id = $1 OR t.provider_id = $1
           ORDER BY t.created_at DESC`,
          [userId]
        );

    return NextResponse.json(transactions);
  } catch (error) {
    console.error('Failed to load transactions:', error);
    return NextResponse.json({ message: 'Unable to load payment records' }, { status: 500 });
  }
}
