import { neon } from '@neondatabase/serverless';
import { NextRequest, NextResponse } from 'next/server';
import { getRouteUserId, getRouteUserRole } from '@/utils/route-user';
import { executePaymentOperation } from '@/lib/payments/operations';
import { getActivePaymentProvider } from '@/lib/payments/mode';

type RouteContext = { params: Promise<{ transactionId: string }> };

export async function PATCH(request: NextRequest, context: RouteContext) {
  const adminId = getRouteUserId(request);
  if (!adminId) {
    return NextResponse.json({ message: 'Authentication required' }, { status: 401 });
  }
  if (getRouteUserRole(request) !== 'admin') {
    return NextResponse.json({ message: 'Administrator access required' }, { status: 403 });
  }
  const provider = getActivePaymentProvider();
  if (!provider) {
    return NextResponse.json(
      { message: 'Marketplace payments are unavailable in this environment.' },
      { status: 503 }
    );
  }

  const { transactionId: rawTransactionId } = await context.params;
  const transactionId = Number(rawTransactionId);
  if (!Number.isSafeInteger(transactionId) || transactionId < 1) {
    return NextResponse.json({ message: 'Invalid transaction id' }, { status: 400 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: 'Invalid request body' }, { status: 400 });
  }
  const decision = body.decision;
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  if (
    (decision !== 'full_refund' && decision !== 'full_payout') ||
    reason.length < 10 ||
    reason.length > 5000
  ) {
    return NextResponse.json(
      { message: 'Choose a full refund or full provider payout and provide a reason.' },
      { status: 400 }
    );
  }

  try {
    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    const rows = await sql.query(
      `WITH eligible AS (
         SELECT d.dispute_id, t.transaction_id
         FROM payment_disputes d
         JOIN transactions t ON t.transaction_id = d.transaction_id
         WHERE d.transaction_id = $1
           AND t.psp_provider = $5
           AND d.status IN ('open', 'awaiting_admin')
           AND (
             d.status = 'awaiting_admin'
             OR d.response_deadline_at <= NOW()
           )
           AND t.funding_status = 'disputed'
           AND t.requester_id <> $2
           AND t.provider_id <> $2
         FOR UPDATE OF d, t
       ),
       changed_transaction AS (
         UPDATE transactions t
         SET funding_status = CASE
               WHEN $3 = 'full_refund' THEN 'refund_pending'
               ELSE 'payout_pending'
             END
         FROM eligible e
         WHERE t.transaction_id = e.transaction_id
         RETURNING t.transaction_id
       ),
       decided AS (
         UPDATE payment_disputes d
         SET status = 'decision_recorded',
             admin_user_id = $2,
             admin_decision = $3,
             admin_reason = $4,
             decided_at = NOW(),
             updated_at = NOW()
         FROM eligible e
         JOIN changed_transaction t ON t.transaction_id = e.transaction_id
         WHERE d.dispute_id = e.dispute_id
         RETURNING d.dispute_id, d.transaction_id
       ),
       audit AS (
         INSERT INTO payment_audit_log
           (transaction_id, actor_id, event_type, details)
         SELECT transaction_id, $2, 'admin_dispute_decision',
                jsonb_build_object('decision', $3, 'reason', $4)
         FROM decided
         RETURNING audit_id
       )
       SELECT dispute_id, transaction_id FROM decided`,
      [transactionId, adminId, decision, reason, provider]
    );

    if (!rows.length) {
      return NextResponse.json(
        { message: 'This dispute is not ready for an authorized decision.' },
        { status: 409 }
      );
    }

    const settlement = await executePaymentOperation(
      sql,
      transactionId,
      decision === 'full_refund' ? 'refund' : 'payout'
    );
    return NextResponse.json({
      dispute_id: rows[0].dispute_id,
      status: 'decision_recorded',
      decision,
      settlement_status: settlement === 'completed' ? 'completed' : 'pending',
    }, { status: 202 });
  } catch (error) {
    console.error('Failed to decide payment dispute:', error);
    return NextResponse.json(
      { message: 'Unable to record or submit the dispute settlement.' },
      { status: 502 }
    );
  }
}
