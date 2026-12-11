import { neon } from '@neondatabase/serverless';
import { NextRequest, NextResponse } from 'next/server';
import {
  getAdyenConfig,
  isAdyenStandardNotification,
  verifyAdyenRawBodyHmac,
  verifyAdyenStandardNotification,
} from '@/lib/payments/adyen';
import { applySuccessfulCheckoutCapture } from '@/lib/payments/capture';
import { executeLateCaptureRefund } from '@/lib/payments/operations';

function textResponse(status: number, body: string) {
  return new NextResponse(body, {
    status,
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
}

async function processCapture(
  sql: ReturnType<typeof neon<false, false>>,
  item: {
    pspReference?: unknown;
    merchantReference?: unknown;
    amount?: { value?: unknown; currency?: unknown };
  }
) {
  if (
    typeof item.pspReference !== 'string' ||
    typeof item.merchantReference !== 'string' ||
    item.amount?.currency !== 'PLN'
  ) {
    throw new Error('Capture notification is missing required payment details.');
  }
  const capturedGrosz = Number(item.amount.value);
  if (!Number.isSafeInteger(capturedGrosz) || capturedGrosz < 1) {
    throw new Error('Capture notification has an invalid amount.');
  }

  const referenceMatch = /^bsh-(\d+)$/.exec(item.merchantReference);
  if (!referenceMatch) throw new Error('Unknown Adyen payment reference.');
  const attemptId = Number(referenceMatch[1]);
  if (!Number.isSafeInteger(attemptId)) throw new Error('Invalid checkout attempt.');

  const paymentReferences = await sql.query(
    `SELECT provider_payment_link_id
     FROM payment_checkout_attempts
     WHERE attempt_id = $1`,
    [attemptId]
  );
  const paymentReference = paymentReferences[0]?.provider_payment_link_id;
  if (typeof paymentReference !== 'string') {
    throw new Error('Checkout attempt has no Adyen payment link reference.');
  }
  const result = await applySuccessfulCheckoutCapture(sql, {
    attemptId,
    capturedGrosz,
    captureReference: item.pspReference,
    paymentReference,
    provider: 'adyen',
  });
  if (result !== 'not_eligible') return;

  await sql.query(
    `UPDATE payment_checkout_attempts
     SET status = 'refund_required',
         capture_psp_reference = $2,
         updated_at = NOW()
     WHERE attempt_id = $1
       AND status IN ('pending', 'expired')`,
    [attemptId, item.pspReference]
  );
  await executeLateCaptureRefund(sql, attemptId, capturedGrosz);
}

export async function POST(request: NextRequest) {
  let config: ReturnType<typeof getAdyenConfig>;
  try {
    config = getAdyenConfig();
  } catch {
    return textResponse(503, 'Payment notifications are not configured.');
  }

  const rawBody = await request.text();
  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return textResponse(400, 'Invalid JSON.');
  }

  try {
    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    if (isAdyenStandardNotification(payload)) {
      if (
        (payload.live !== 'true' && payload.live !== 'false') ||
        (payload.live === 'true') !== (config.environment === 'live')
      ) {
        return textResponse(400, 'Webhook environment does not match configuration.');
      }
      for (const entry of payload.notificationItems) {
        const item = entry.NotificationRequestItem;
        if (!verifyAdyenStandardNotification(config, item)) {
          return textResponse(401, 'Invalid webhook signature.');
        }
        if (
          item.merchantAccountCode !== config.merchantAccount ||
          typeof item.pspReference !== 'string' ||
          typeof item.eventCode !== 'string' ||
          typeof item.success !== 'string'
        ) {
          return textResponse(400, 'Invalid notification fields.');
        }

        const eventKey = [
          item.pspReference,
          item.eventCode,
          item.success,
          item.merchantReference,
        ].join(':');
        const events = await sql.query(
          `INSERT INTO payment_events
             (provider, event_key, event_type, provider_reference, successful)
           VALUES ('adyen', $1, $2, $3, $4)
           ON CONFLICT (provider, event_key)
           DO UPDATE SET received_at = payment_events.received_at
           WHERE payment_events.processed_at IS NULL
           RETURNING event_key`,
          [
            eventKey,
            item.eventCode,
            item.pspReference,
            item.success === 'true',
          ]
        );
        if (!events.length) continue;

        try {
          if (item.eventCode === 'CAPTURE' && item.success === 'true') {
            await processCapture(sql, item);
          } else if (item.eventCode === 'CAPTURE' && item.success === 'false') {
            await sql.query(
              `UPDATE payment_checkout_attempts
               SET status = 'failed', updated_at = NOW()
               WHERE provider_reference = $1 AND status = 'pending'`,
              [item.merchantReference]
            );
          } else if (
            item.eventCode === 'AUTHORISATION' &&
            item.success === 'false' &&
            typeof item.merchantReference === 'string'
          ) {
            await sql.query(
              `UPDATE payment_checkout_attempts
               SET status = 'failed', updated_at = NOW()
               WHERE provider_reference = $1 AND status = 'pending'`,
              [item.merchantReference]
            );
          } else if (
            item.eventCode === 'REFUND' &&
            item.success === 'true' &&
            typeof item.originalReference === 'string'
          ) {
            await sql.query(
              `WITH refunded_transactions AS (
                 UPDATE transactions
                 SET funding_status = 'refunded',
                     payment_status = 'failed',
                     settled_at = NOW()
                 WHERE psp_capture_reference = $1
                   AND funding_status IN ('refund_pending', 'disputed')
                 RETURNING transaction_id, requester_id, proposal_id
               ),
               completed_operations AS (
                 UPDATE payment_operations o
                 SET status = 'completed', updated_at = NOW()
                 FROM refunded_transactions t
                 WHERE o.transaction_id = t.transaction_id
                   AND o.operation_type = 'refund'
                 RETURNING o.operation_id
               ),
               resolved_disputes AS (
                 UPDATE payment_disputes d
                 SET status = 'resolved', updated_at = NOW()
                 FROM refunded_transactions t
                 WHERE d.transaction_id = t.transaction_id
                   AND d.status = 'decision_recorded'
                   AND d.admin_decision = 'full_refund'
                 RETURNING d.dispute_id
               ),
               cancelled_needs AS (
                 UPDATE requests r
                 SET status = 'cancelled'
                 FROM refunded_transactions t
                 JOIN proposals p ON p.proposal_id = t.proposal_id
                 WHERE r.request_id = p.request_id
                 RETURNING r.request_id
               )
               SELECT transaction_id FROM refunded_transactions`,
              [item.originalReference]
            );
            await sql.query(
              `UPDATE payment_checkout_attempts
               SET status = 'refunded', updated_at = NOW()
               WHERE capture_psp_reference = $1
                 AND status = 'refund_pending'`,
              [item.originalReference]
            );
          } else if (
            item.eventCode === 'REFUND' &&
            item.success === 'false' &&
            typeof item.originalReference === 'string'
          ) {
            await sql.query(
              `UPDATE payment_operations o
               SET status = 'failed', error_code = 'provider_refund_failed',
                   updated_at = NOW()
               FROM transactions t
               WHERE t.transaction_id = o.transaction_id
                 AND t.psp_capture_reference = $1
                 AND o.operation_type = 'refund'`,
              [item.originalReference]
            );
            await sql.query(
              `UPDATE payment_checkout_attempts
               SET error_code = 'provider_refund_failed', updated_at = NOW()
               WHERE capture_psp_reference = $1
                 AND status = 'refund_pending'`,
              [item.originalReference]
            );
          }
          await sql.query(
            `UPDATE payment_events
             SET processed_at = NOW(), processing_error = NULL
             WHERE provider = 'adyen' AND event_key = $1`,
            [eventKey]
          );
        } catch (error) {
          await sql.query(
            `UPDATE payment_events
             SET processing_error = $2
             WHERE provider = 'adyen' AND event_key = $1`,
            [
              eventKey,
              error instanceof Error ? error.message.slice(0, 200) : 'processing_error',
            ]
          );
          throw error;
        }
      }
      return textResponse(200, '[accepted]');
    }

    const headerSignature = request.headers.get('hmacsignature');
    if (!verifyAdyenRawBodyHmac(config, rawBody, headerSignature)) {
      return textResponse(401, 'Invalid webhook signature.');
    }

    if (
      typeof payload === 'object' &&
      payload !== null &&
      'type' in payload &&
      payload.type === 'balancePlatform.transfer.updated' &&
      'data' in payload &&
      typeof payload.data === 'object' &&
      payload.data !== null
    ) {
      const data = payload.data as Record<string, unknown>;
      if (
        !('environment' in payload) ||
        payload.environment !== config.environment
      ) {
        return textResponse(400, 'Webhook environment does not match configuration.');
      }
      if (
        typeof data.id !== 'string' ||
        typeof data.status !== 'string' ||
        typeof data.reference !== 'string'
      ) {
        return textResponse(400, 'Invalid transfer notification fields.');
      }

      const eventKey = `${data.id}:${data.status}:${data.reference}`;
      const successful = data.status === 'booked';
      const events = await sql.query(
        `INSERT INTO payment_events
           (provider, event_key, event_type, provider_reference, successful)
         VALUES ('adyen', $1, 'balancePlatform.transfer.updated', $2, $3)
         ON CONFLICT (provider, event_key)
         DO UPDATE SET received_at = payment_events.received_at
         WHERE payment_events.processed_at IS NULL
         RETURNING event_key`,
        [eventKey, data.id, successful]
      );
      if (!events.length) return textResponse(200, '[accepted]');

      if (successful) {
        await sql.query(
          `WITH completed_operation AS (
             UPDATE payment_operations o
             SET status = 'completed', provider_reference = $1,
                 error_code = NULL, updated_at = NOW()
             WHERE o.operation_type = 'payout'
               AND (
                 o.provider_reference = $1
                 OR o.idempotency_key = $2
               )
               AND o.status IN ('pending', 'submitted', 'failed')
             RETURNING o.transaction_id
           ),
           settled AS (
             UPDATE transactions t
             SET funding_status = 'paid_out',
                 payment_status = 'completed',
                 work_status = 'completed',
                 settled_at = NOW()
             FROM completed_operation o
             WHERE t.transaction_id = o.transaction_id
               AND t.funding_status = 'payout_pending'
             RETURNING t.transaction_id, t.requester_id, t.provider_id,
                       t.proposal_id
           ),
           completed_need AS (
             UPDATE requests r
             SET status = 'done'
             FROM settled t
             JOIN proposals p ON p.proposal_id = t.proposal_id
             WHERE r.request_id = p.request_id
               AND r.status = 'in_progress'
             RETURNING r.request_id
           ),
           resolved_disputes AS (
             UPDATE payment_disputes d
             SET status = 'resolved', updated_at = NOW()
             FROM settled t
             WHERE d.transaction_id = t.transaction_id
               AND d.status = 'decision_recorded'
             RETURNING d.dispute_id
           ),
           notifications AS (
             INSERT INTO payment_notifications
               (transaction_id, user_id, notification_type, message)
             SELECT transaction_id, participant.user_id,
                    'provider_payout_confirmed',
                    'The provider payout was confirmed and the deal is complete.'
             FROM settled
             CROSS JOIN LATERAL (
               VALUES (requester_id), (provider_id)
             ) AS participant(user_id)
             ON CONFLICT (transaction_id, user_id, notification_type) DO NOTHING
             RETURNING notification_id
           ),
           audit AS (
             INSERT INTO payment_audit_log
               (transaction_id, event_type, details)
             SELECT transaction_id, 'provider_payout_confirmed',
                    jsonb_build_object('transfer_id', $1)
             FROM settled
             RETURNING audit_id
           )
           SELECT transaction_id FROM settled`,
          [data.id, data.reference]
        );
      } else if (
        data.status === 'failed' ||
        data.status === 'cancelled' ||
        data.status === 'returned'
      ) {
        await sql.query(
          `UPDATE payment_operations
           SET status = 'failed', error_code = $3, updated_at = NOW()
           WHERE operation_type = 'payout'
             AND (provider_reference = $1 OR idempotency_key = $2)`,
          [data.id, data.reference, `transfer_${data.status}`]
        );
      }
      await sql.query(
        `UPDATE payment_events
         SET processed_at = NOW(), processing_error = NULL
         WHERE provider = 'adyen' AND event_key = $1`,
        [eventKey]
      );
      return textResponse(200, '[accepted]');
    }

    return textResponse(400, 'Unsupported signed webhook type.');
  } catch (error) {
    console.error('Failed to process Adyen notification:', error);
    return textResponse(500, 'Notification processing failed.');
  }
}
