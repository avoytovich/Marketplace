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
    const [operations, checkoutAttempts, webhookErrors] = await Promise.all([
      sql.query(
        `SELECT o.operation_id, o.transaction_id, o.operation_type,
                o.status, o.attempt_count, o.provider_reference,
                o.error_code, o.updated_at
         FROM payment_operations o
         WHERE o.status = 'failed' OR o.attempt_count >= 5
         ORDER BY o.updated_at DESC
         LIMIT 100`
      ),
      sql.query(
        `SELECT attempt_id, proposal_id, status, total_amount, currency,
                capture_psp_reference, refund_reference,
                refund_attempt_count, error_code, updated_at
         FROM payment_checkout_attempts
         WHERE status = 'capture_review_required'
            OR (status = 'refund_pending' AND refund_attempt_count >= 5)
            OR error_code = 'provider_refund_failed'
         ORDER BY updated_at DESC
         LIMIT 100`
      ),
      sql.query(
        `SELECT provider, event_key, event_type, provider_reference,
                processing_error, received_at
         FROM payment_events
         WHERE processing_error IS NOT NULL
         ORDER BY received_at DESC
         LIMIT 100`
      ),
    ]);
    return NextResponse.json({
      operations,
      checkout_attempts: checkoutAttempts,
      webhook_errors: webhookErrors,
    });
  } catch (error) {
    console.error('Failed to load payment operation alerts:', error);
    return NextResponse.json(
      { message: 'Unable to load payment operation alerts.' },
      { status: 500 }
    );
  }
}
