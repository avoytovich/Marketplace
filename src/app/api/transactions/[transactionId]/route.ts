import { neon } from '@neondatabase/serverless';
import { NextRequest, NextResponse } from 'next/server';
import { getRouteUserId } from '@/utils/route-user';
import { executePaymentOperation } from '@/lib/payments/operations';
import { getActivePaymentProvider } from '@/lib/payments/mode';

type RouteContext = { params: Promise<{ transactionId: string }> };

function isReason(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length >= 10 && value.trim().length <= 5000;
}

async function openDispute(
  sql: ReturnType<typeof neon<false, false>>,
  transactionId: number,
  actorId: number,
  reason: string,
  provider: string
) {
  return sql.query(
    `WITH eligible AS (
       SELECT t.transaction_id, t.requester_id, t.provider_id,
              t.funding_status, t.work_started_at, t.delivery_deadline_at
       FROM transactions t
       WHERE t.transaction_id = $1
         AND t.psp_provider = $4
         AND t.funding_status IN ('funded', 'delivered')
         AND (t.requester_id = $2 OR t.provider_id = $2)
         AND NOT EXISTS (
           SELECT 1 FROM payment_disputes d
           WHERE d.transaction_id = t.transaction_id
         )
         AND (
           (t.requester_id = $2 AND t.funding_status = 'delivered')
           OR (t.work_started_at IS NOT NULL)
           OR (t.requester_id = $2 AND t.delivery_deadline_at <= NOW())
         )
       FOR UPDATE
     ),
     disputed AS (
       UPDATE transactions t
       SET funding_status = 'disputed', work_status = 'disputed'
       FROM eligible e
       WHERE t.transaction_id = e.transaction_id
       RETURNING t.transaction_id, t.requester_id, t.provider_id
     ),
     created_dispute AS (
       INSERT INTO payment_disputes
         (transaction_id, status, opener_user_id, opener_reason,
          respondent_user_id, response_deadline_at, created_at, updated_at)
       SELECT transaction_id, 'open', $2, $3,
              CASE WHEN requester_id = $2 THEN provider_id ELSE requester_id END,
              ((NOW() AT TIME ZONE 'Europe/Warsaw')
                 + INTERVAL '7 days') AT TIME ZONE 'Europe/Warsaw',
              NOW(), NOW()
       FROM disputed
       RETURNING dispute_id, transaction_id
     ),
     audit AS (
       INSERT INTO payment_audit_log
         (transaction_id, actor_id, event_type, details)
       SELECT transaction_id, $2, 'dispute_opened',
              jsonb_build_object('reason', $3)
       FROM created_dispute
       RETURNING audit_id
     )
     SELECT dispute_id, transaction_id FROM created_dispute`,
    [transactionId, actorId, reason, provider]
  );
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const actorId = getRouteUserId(request);
  if (!actorId) {
    return NextResponse.json({ message: 'Authentication required' }, { status: 401 });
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
  const action = body.action;
  if (
    action !== 'start_work' &&
    action !== 'deliver_work' &&
    action !== 'accept_delivery' &&
    action !== 'open_dispute' &&
    action !== 'respond_to_dispute' &&
    action !== 'cancel'
  ) {
    return NextResponse.json({ message: 'Unsupported transaction action' }, { status: 400 });
  }

  try {
    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);

    if (action === 'start_work') {
      const rows = await sql.query(
        `WITH changed AS (
           UPDATE transactions
           SET work_status = 'started', work_started_at = NOW()
           WHERE transaction_id = $1
             AND provider_id = $2
             AND psp_provider = $3
             AND funding_status = 'funded'
             AND work_status = 'not_started'
             AND work_started_at IS NULL
           RETURNING transaction_id
         ),
         audit AS (
           INSERT INTO payment_audit_log
             (transaction_id, actor_id, event_type)
           SELECT transaction_id, $2, 'work_started'
           FROM changed
           RETURNING audit_id
         )
         SELECT transaction_id FROM changed`,
        [transactionId, actorId, provider]
      );
      if (!rows.length) {
        return NextResponse.json(
          { message: 'Only the selected provider can start funded work once.' },
          { status: 409 }
        );
      }
      return NextResponse.json({ transaction_id: transactionId, work_status: 'started' });
    }

    if (action === 'deliver_work') {
      const rows = await sql.query(
        `WITH changed AS (
           UPDATE transactions
           SET work_status = 'delivered',
               funding_status = 'delivered',
               delivered_at = NOW(),
               review_deadline_at =
                 ((NOW() AT TIME ZONE 'Europe/Warsaw')
                   + INTERVAL '7 days') AT TIME ZONE 'Europe/Warsaw'
           WHERE transaction_id = $1
             AND provider_id = $2
             AND psp_provider = $3
             AND funding_status = 'funded'
             AND work_status = 'started'
             AND work_started_at IS NOT NULL
           RETURNING transaction_id, requester_id, review_deadline_at
         ),
         audit AS (
           INSERT INTO payment_audit_log
             (transaction_id, actor_id, event_type, details)
           SELECT transaction_id, $2, 'work_delivered',
                  jsonb_build_object('review_deadline_at', review_deadline_at)
           FROM changed
           RETURNING audit_id
         )
         SELECT transaction_id, review_deadline_at FROM changed`,
        [transactionId, actorId, provider]
      );
      if (!rows.length) {
        return NextResponse.json(
          { message: 'Only the selected provider can deliver work after starting it.' },
          { status: 409 }
        );
      }
      return NextResponse.json({
        transaction_id: transactionId,
        funding_status: 'delivered',
        review_deadline_at: rows[0].review_deadline_at,
      });
    }

    if (action === 'open_dispute') {
      if (!isReason(body.reason)) {
        return NextResponse.json(
          { message: 'A dispute reason between 10 and 5000 characters is required.' },
          { status: 400 }
        );
      }
      const disputes = await openDispute(
        sql,
        transactionId,
        actorId,
        body.reason.trim(),
        provider
      );
      if (!disputes.length) {
        return NextResponse.json(
          { message: 'This transaction is not eligible for a dispute or already has one.' },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { dispute_id: disputes[0].dispute_id, funding_status: 'disputed' },
        { status: 201 }
      );
    }

    if (action === 'respond_to_dispute') {
      if (!isReason(body.reason)) {
        return NextResponse.json(
          { message: 'A response between 10 and 5000 characters is required.' },
          { status: 400 }
        );
      }
      const rows = await sql.query(
        `WITH changed AS (
           UPDATE payment_disputes d
           SET status = 'awaiting_admin',
               respondent_response = $3,
               responded_at = NOW(),
               updated_at = NOW()
           FROM transactions t
           WHERE d.transaction_id = $1
             AND d.transaction_id = t.transaction_id
             AND d.respondent_user_id = $2
             AND d.status = 'open'
             AND t.psp_provider = $4
             AND d.response_deadline_at > NOW()
           RETURNING d.dispute_id, d.transaction_id
         ),
         audit AS (
           INSERT INTO payment_audit_log
             (transaction_id, actor_id, event_type, details)
           SELECT transaction_id, $2, 'dispute_response_submitted',
                  jsonb_build_object('dispute_id', dispute_id)
           FROM changed
           RETURNING audit_id
         )
         SELECT dispute_id, transaction_id FROM changed`,
        [transactionId, actorId, body.reason.trim(), provider]
      );
      if (!rows.length) {
        return NextResponse.json(
          { message: 'Only the other participant may respond before the dispute deadline.' },
          { status: 409 }
        );
      }
      return NextResponse.json({ dispute_id: rows[0].dispute_id, status: 'awaiting_admin' });
    }

    if (action === 'cancel') {
      if (!isReason(body.reason)) {
        return NextResponse.json(
          { message: 'A cancellation reason between 10 and 5000 characters is required.' },
          { status: 400 }
        );
      }
      const cancelled = await sql.query(
        `WITH eligible AS (
           SELECT transaction_id, requester_id, provider_id,
                  work_started_at, funding_status
           FROM transactions
           WHERE transaction_id = $1
             AND psp_provider = $4
             AND funding_status = 'funded'
             AND work_started_at IS NULL
             AND (requester_id = $2 OR provider_id = $2)
           FOR UPDATE
         ),
         changed AS (
           UPDATE transactions t
           SET funding_status = 'refund_pending', work_status = 'cancelled'
           FROM eligible e
           WHERE t.transaction_id = e.transaction_id
           RETURNING t.transaction_id
         ),
         audit AS (
           INSERT INTO payment_audit_log
             (transaction_id, actor_id, event_type, details)
           SELECT transaction_id, $2, 'pre_work_cancellation',
                  jsonb_build_object('reason', $3)
           FROM changed
           RETURNING audit_id
         )
         SELECT transaction_id FROM changed`,
        [transactionId, actorId, body.reason.trim(), provider]
      );
      if (cancelled.length) {
        const settlement = await executePaymentOperation(
          sql,
          transactionId,
          'refund'
        );
        return NextResponse.json({
          transaction_id: transactionId,
          funding_status:
            settlement === 'completed' ? 'refunded' : 'refund_pending',
          message:
            settlement === 'completed'
              ? 'The simulated refund was completed. No real payment was made.'
              : 'Refund was requested and awaits PSP confirmation.',
        }, { status: 202 });
      }

      const dispute = await openDispute(
        sql,
        transactionId,
        actorId,
        `Cancellation after work started: ${body.reason.trim()}`,
        provider
      );
      if (!dispute.length) {
        return NextResponse.json(
          { message: 'This transaction cannot be cancelled in its current state.' },
          { status: 409 }
        );
      }
      return NextResponse.json({
        dispute_id: dispute[0].dispute_id,
        funding_status: 'disputed',
      }, { status: 201 });
    }

    if (action === 'accept_delivery') {
      const rows = await sql.query(
        `WITH changed AS (
           UPDATE transactions
           SET funding_status = 'payout_pending'
           WHERE transaction_id = $1
             AND requester_id = $2
             AND psp_provider = $3
             AND funding_status = 'delivered'
             AND work_status = 'delivered'
             AND review_deadline_at > NOW()
             AND NOT EXISTS (
               SELECT 1 FROM payment_disputes d
               WHERE d.transaction_id = transactions.transaction_id
             )
           RETURNING transaction_id
         ),
         audit AS (
           INSERT INTO payment_audit_log
             (transaction_id, actor_id, event_type)
           SELECT transaction_id, $2, 'delivery_accepted'
           FROM changed
           RETURNING audit_id
         )
         SELECT transaction_id FROM changed`,
        [transactionId, actorId, provider]
      );
      if (!rows.length) {
        return NextResponse.json(
          { message: 'Only the requester can accept an active delivered offer.' },
          { status: 409 }
        );
      }
      const settlement = await executePaymentOperation(
        sql,
        transactionId,
        'payout'
      );
      return NextResponse.json({
        transaction_id: transactionId,
        funding_status:
          settlement === 'completed' ? 'paid_out' : 'payout_pending',
        message:
          settlement === 'completed'
            ? 'The simulated provider payout was completed. No real payment was made.'
            : 'Payout was requested and awaits PSP confirmation.',
      }, { status: 202 });
    }

    return NextResponse.json({ message: 'Unsupported transaction action' }, { status: 400 });
  } catch (error) {
    console.error('Failed to update transaction:', error);
    return NextResponse.json(
      { message: 'Unable to complete this transaction action.' },
      { status: 502 }
    );
  }
}
