import { neon } from '@neondatabase/serverless';
import { NextRequest, NextResponse } from 'next/server';
import { getAdyenConfig } from '@/lib/payments/adyen';
import {
  executeLateCaptureRefund,
  executePaymentOperation,
} from '@/lib/payments/operations';
import { getActivePaymentProvider } from '@/lib/payments/mode';
import { parsePlnToGrosz } from '@/lib/payments/pricing';
import { isAuthorizedCronRequest } from '@/utils/cron-auth';

export async function GET(request: NextRequest) {
  if (!isAuthorizedCronRequest(request)) {
    return NextResponse.json({ message: 'Not authorized' }, { status: 401 });
  }
  const provider = getActivePaymentProvider();
  if (!provider) {
    return NextResponse.json(
      { message: 'Marketplace payments are unavailable in this environment.' },
      { status: 503 }
    );
  }
  if (provider === 'adyen') {
    try {
      getAdyenConfig();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Payment provider is unavailable.';
      return NextResponse.json({ message }, { status: 503 });
    }
  }

  try {
    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    await sql.query(
      `UPDATE payment_checkout_attempts
       SET status = 'expired', updated_at = NOW()
       WHERE status IN ('creating', 'pending')
         AND provider_reference LIKE $1
         AND expires_at <= NOW()`,
      [provider === 'simulation' ? 'simulation-checkout-%' : 'bsh-%']
    );

    await sql.query(
      `INSERT INTO payment_notifications
         (transaction_id, user_id, notification_type, message)
       SELECT t.transaction_id, t.requester_id, 'delivery_review_day_5',
              'Your provider marked the work delivered. Review it and accept or open a dispute before the seven-day review period ends.'
       FROM transactions t
       WHERE t.funding_status = 'delivered'
         AND t.psp_provider = $1
         AND t.review_deadline_at > NOW()
         AND ((t.delivered_at AT TIME ZONE 'Europe/Warsaw')
              + INTERVAL '5 days') AT TIME ZONE 'Europe/Warsaw' <= NOW()
         AND NOT EXISTS (
           SELECT 1 FROM payment_disputes d
           WHERE d.transaction_id = t.transaction_id
         )
       ON CONFLICT (transaction_id, user_id, notification_type) DO NOTHING`,
      [provider]
    );

    const duePayouts = await sql.query(
      `WITH due AS (
         SELECT transaction_id, requester_id
         FROM transactions t
         WHERE t.funding_status = 'delivered'
           AND t.psp_provider = $1
           AND t.review_deadline_at <= NOW()
           AND NOT EXISTS (
             SELECT 1 FROM payment_disputes d
             WHERE d.transaction_id = t.transaction_id
           )
         FOR UPDATE
       ),
       changed AS (
         UPDATE transactions t
         SET funding_status = 'payout_pending'
         FROM due d
         WHERE t.transaction_id = d.transaction_id
           AND t.funding_status = 'delivered'
         RETURNING t.transaction_id, d.requester_id
       ),
       audit AS (
         INSERT INTO payment_audit_log
           (transaction_id, event_type, details)
         SELECT transaction_id, 'review_timeout_payout',
                jsonb_build_object('reason', 'requester_review_period_expired')
         FROM changed
         RETURNING audit_id
       )
       SELECT transaction_id, requester_id FROM changed`,
      [provider]
    );

    await sql.query(
      `UPDATE payment_disputes
       SET status = 'awaiting_admin', updated_at = NOW()
       WHERE status = 'open'
         AND response_deadline_at <= NOW()
         AND transaction_id IN (
           SELECT transaction_id FROM transactions WHERE psp_provider = $1
         )`,
      [provider]
    );

    const retryOperations = await sql.query(
      `SELECT o.transaction_id, o.operation_type
       FROM payment_operations o
       JOIN transactions t ON t.transaction_id = o.transaction_id
       WHERE o.status = 'failed'
         AND t.psp_provider = $1
         AND o.attempt_count < 5
         AND (
           (o.operation_type = 'payout' AND t.funding_status = 'payout_pending')
           OR (o.operation_type = 'refund' AND t.funding_status = 'refund_pending')
         )
           AND o.operation_type IN ('payout', 'refund')
       ORDER BY o.created_at ASC
       LIMIT 50`,
      [provider]
    );
    const lateRefunds =
      provider === 'adyen'
        ? await sql.query(
            `SELECT attempt_id, total_amount
             FROM payment_checkout_attempts
             WHERE status IN ('refund_pending', 'refund_required')
               AND provider_reference LIKE 'bsh-%'
               AND capture_psp_reference IS NOT NULL
               AND refund_reference IS NULL
               AND refund_attempt_count < 5
               AND error_code IS DISTINCT FROM 'provider_refund_failed'
             ORDER BY updated_at ASC
             LIMIT 50`
          )
        : [];

    const operations = [
      ...duePayouts.map((row) => ({
        transactionId: Number(row.transaction_id),
        type: 'payout' as const,
      })),
      ...retryOperations.map((row) => ({
        transactionId: Number(row.transaction_id),
        type: row.operation_type as 'payout' | 'refund',
      })),
    ];
    const results: Array<{
      transaction_id?: number;
      attempt_id?: number;
      status: string;
    }> = [];
    for (const operation of operations) {
      try {
        const status = await executePaymentOperation(
          sql,
          operation.transactionId,
          operation.type
        );
        results.push({
          transaction_id: operation.transactionId,
          status,
        });
      } catch (error) {
        console.error(
          `Payment operation retry failed for transaction ${operation.transactionId}:`,
          error
        );
        results.push({
          transaction_id: operation.transactionId,
          status: 'failed',
        });
      }
    }
    for (const attempt of lateRefunds) {
      try {
        const amountGrosz = parsePlnToGrosz(attempt.total_amount);
        if (amountGrosz === null) {
          throw new Error('Late-capture refund has an invalid amount.');
        }
        const status = await executeLateCaptureRefund(
          sql,
          Number(attempt.attempt_id),
          amountGrosz
        );
        results.push({
          attempt_id: Number(attempt.attempt_id),
          status: `late_refund_${status}`,
        });
      } catch (error) {
        console.error(
          `Late-capture refund retry failed for attempt ${attempt.attempt_id}:`,
          error
        );
        results.push({
          attempt_id: Number(attempt.attempt_id),
          status: 'late_refund_failed',
        });
      }
    }

    return NextResponse.json({
      expired_checkouts: 'processed',
      due_payouts: duePayouts.length,
      retried_operations: retryOperations.length,
      retried_late_refunds: lateRefunds.length,
      operations: results,
    });
  } catch (error) {
    console.error('Failed to process marketplace payment deadlines:', error);
    return NextResponse.json(
      { message: 'Unable to process payment deadlines.' },
      { status: 500 }
    );
  }
}
