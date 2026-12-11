import type { neon } from '@neondatabase/serverless';

type NeonSql = ReturnType<typeof neon<false, false>>;
export type CheckoutCaptureProvider = 'adyen' | 'simulation';
export type CheckoutCaptureResult =
  | 'funded'
  | 'already_funded'
  | 'not_eligible';

export async function applySuccessfulCheckoutCapture(
  sql: NeonSql,
  input: {
    attemptId: number;
    capturedGrosz: number;
    captureReference: string;
    paymentReference: string;
    provider: CheckoutCaptureProvider;
    actorId?: number;
  }
): Promise<CheckoutCaptureResult> {
  const existing = await sql.query(
    `SELECT status, capture_psp_reference
     FROM payment_checkout_attempts
     WHERE attempt_id = $1`,
    [input.attemptId]
  );
  if (!existing.length) throw new Error('Checkout attempt not found.');
  if (
    existing[0].status === 'funded' &&
    existing[0].capture_psp_reference === input.captureReference
  ) {
    return 'already_funded';
  }

  const funded = await sql.query(
    `WITH eligible AS (
       SELECT a.attempt_id, a.request_id, a.proposal_id, a.requester_id,
              a.offer_amount, a.commission_rate_bps, a.commission_amount,
              a.total_amount, a.requester_terms_version,
              a.requester_terms_accepted_at, p.seller_id, p.delivery_days
       FROM payment_checkout_attempts a
       JOIN proposals p ON p.proposal_id = a.proposal_id
       JOIN requests r ON r.request_id = a.request_id
       WHERE a.attempt_id = $1
         AND a.status = 'pending'
         AND a.expires_at > NOW()
         AND a.total_amount = $2
         AND r.status = 'open'
         AND (r.needed_by IS NULL
              OR r.needed_by >= (NOW() AT TIME ZONE 'Europe/Warsaw')::date)
         AND r.user_id = a.requester_id
         AND p.status = 'pending'
       FOR UPDATE OF a, p, r
     ),
     accepted_offer AS (
       UPDATE proposals p
       SET status = 'accepted'
       FROM eligible e
       WHERE p.proposal_id = e.proposal_id
       RETURNING p.proposal_id, p.request_id, p.seller_id
     ),
     rejected_offers AS (
       UPDATE proposals p
       SET status = 'rejected'
       FROM accepted_offer a
       WHERE p.request_id = a.request_id
         AND p.proposal_id <> a.proposal_id
         AND p.status = 'pending'
       RETURNING p.proposal_id
     ),
     closed_need AS (
       UPDATE requests r
       SET status = 'in_progress'
       FROM accepted_offer a
       WHERE r.request_id = a.request_id
         AND r.status = 'open'
       RETURNING r.request_id
     ),
     created_transaction AS (
       INSERT INTO transactions
         (proposal_id, buyer_id, seller_id, requester_id, provider_id, amount,
          payment_status, funding_status, work_status, currency,
          commission_rate_bps, commission_amount, total_amount, delivery_days,
          checkout_attempt_id, requester_terms_version,
          requester_terms_accepted_at, psp_provider,
          psp_payment_reference, psp_capture_reference, delivery_deadline_at,
          created_at)
       SELECT e.proposal_id, e.requester_id, e.seller_id, e.requester_id,
              e.seller_id, e.offer_amount, 'pending', 'funded', 'not_started',
              'PLN', e.commission_rate_bps, e.commission_amount, e.total_amount,
              e.delivery_days, e.attempt_id, e.requester_terms_version,
              e.requester_terms_accepted_at, $4, $5, $3,
              ((NOW() AT TIME ZONE 'Europe/Warsaw')
                 + (e.delivery_days * INTERVAL '1 day'))
                AT TIME ZONE 'Europe/Warsaw',
              NOW()
       FROM eligible e
       JOIN accepted_offer a ON a.proposal_id = e.proposal_id
       JOIN closed_need n ON n.request_id = e.request_id
       ON CONFLICT (proposal_id) DO NOTHING
       RETURNING transaction_id, proposal_id, requester_id, provider_id
     ),
     updated_attempt AS (
       UPDATE payment_checkout_attempts a
       SET status = 'funded',
           capture_psp_reference = $3,
           updated_at = NOW()
       FROM created_transaction t
       WHERE a.attempt_id = $1
       RETURNING a.attempt_id, t.transaction_id
     ),
     audit AS (
       INSERT INTO payment_audit_log
         (transaction_id, attempt_id, actor_id, event_type, details)
       SELECT transaction_id, $1, $6, 'payment_captured',
              jsonb_build_object(
                'provider', $4,
                'provider_reference', $3
              )
       FROM updated_attempt
       RETURNING audit_id
     )
     SELECT transaction_id FROM updated_attempt`,
    [
      input.attemptId,
      (input.capturedGrosz / 100).toFixed(2),
      input.captureReference,
      input.provider,
      input.paymentReference,
      input.actorId ?? null,
    ]
  );

  if (funded.length) return 'funded';

  const latest = await sql.query(
    `SELECT status, capture_psp_reference
     FROM payment_checkout_attempts
     WHERE attempt_id = $1`,
    [input.attemptId]
  );
  if (
    latest[0]?.status === 'funded' &&
    latest[0]?.capture_psp_reference === input.captureReference
  ) {
    return 'already_funded';
  }
  return 'not_eligible';
}
