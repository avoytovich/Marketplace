import { neon } from '@neondatabase/serverless';
import { NextRequest, NextResponse } from 'next/server';
import { getRouteUserId, getRouteUserRole } from '@/utils/route-user';

export async function GET(request: NextRequest) {
  const adminId = getRouteUserId(request);
  if (!adminId) {
    return NextResponse.json({ message: 'Authentication required' }, { status: 401 });
  }
  if (getRouteUserRole(request) !== 'admin') {
    return NextResponse.json({ message: 'Administrator access required' }, { status: 403 });
  }

  try {
    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    const disputes = await sql.query(
      `SELECT d.dispute_id, d.transaction_id, d.status, d.opener_user_id,
              opener.username AS opener_name, d.opener_reason, d.opened_at,
              d.respondent_user_id, respondent.username AS respondent_name,
              d.respondent_response, d.responded_at, d.response_deadline_at,
              d.admin_decision, d.admin_reason, d.decided_at,
              t.proposal_id, t.requester_id, t.provider_id, t.amount,
              t.commission_amount, t.total_amount, t.currency,
              r.title AS need_title
       FROM payment_disputes d
       JOIN transactions t ON t.transaction_id = d.transaction_id
       JOIN proposals p ON p.proposal_id = t.proposal_id
       JOIN requests r ON r.request_id = p.request_id
       JOIN users opener ON opener.user_id = d.opener_user_id
       JOIN users respondent ON respondent.user_id = d.respondent_user_id
       WHERE d.status <> 'resolved'
       ORDER BY d.opened_at ASC`
    );
    return NextResponse.json(disputes);
  } catch (error) {
    console.error('Failed to load payment disputes:', error);
    return NextResponse.json({ message: 'Unable to load payment disputes' }, { status: 500 });
  }
}
