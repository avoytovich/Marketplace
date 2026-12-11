import type { neon } from '@neondatabase/serverless';
import { applySuccessfulCheckoutCapture } from './capture.ts';
import {
  calculateDealPrice,
  groszToDecimal,
  parsePlnToGrosz,
  PAYMENT_TERMS_VERSION,
} from './pricing.ts';
import { isSimulationModeEnabled } from './mode.ts';

type NeonSql = ReturnType<typeof neon<false, false>>;

export type SimulationOutcome = 'success' | 'failure' | 'cancelled';

export class SimulationError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

interface SimulationAttempt {
  attempt_id: number;
  proposal_id: number;
  expires_at: string;
  offer_amount: string;
  commission_amount: string;
  total_amount: string;
}

function assertSimulationEnabled() {
  if (!isSimulationModeEnabled()) {
    throw new SimulationError('Local payment simulation is unavailable.', 503);
  }
}

function attemptResponse(attempt: SimulationAttempt) {
  return {
    attempt_id: Number(attempt.attempt_id),
    proposal_id: Number(attempt.proposal_id),
    expires_at: attempt.expires_at,
    price: {
      currency: 'PLN',
      offer_amount: attempt.offer_amount,
      commission_amount: attempt.commission_amount,
      total_amount: attempt.total_amount,
      provider_payout: attempt.offer_amount,
    },
  };
}

export async function createSimulationCheckout(
  sql: NeonSql,
  requesterId: number,
  proposalId: number
) {
  assertSimulationEnabled();

  const eligible = await sql.query(
    `SELECT p.proposal_id, p.request_id, p.price, p.delivery_days,
            p.provider_terms_version, p.provider_terms_accepted_at,
            r.user_id AS requester_id
     FROM proposals p
     JOIN requests r ON r.request_id = p.request_id
     WHERE p.proposal_id = $1
       AND p.status = 'pending'
       AND p.delivery_days > 0
       AND p.provider_terms_version = $2
       AND p.provider_terms_accepted_at IS NOT NULL
       AND r.status = 'open'
       AND (r.needed_by IS NULL
            OR r.needed_by >= (NOW() AT TIME ZONE 'Europe/Warsaw')::date)
       AND r.user_id = $3
     LIMIT 1`,
    [proposalId, PAYMENT_TERMS_VERSION, requesterId]
  );
  if (!eligible.length) {
    throw new SimulationError(
      'This offer is unavailable for simulation checkout. It must be pending and have current provider consent.',
      409
    );
  }

  const offer = eligible[0] as {
    proposal_id: number;
    request_id: number;
    price: string | number;
  };
  const offerAmountGrosz = parsePlnToGrosz(offer.price);
  if (offerAmountGrosz === null) {
    throw new SimulationError('The offer has an invalid PLN amount.', 409);
  }
  const price = calculateDealPrice(offerAmountGrosz);

  await sql.query(
    `UPDATE payment_checkout_attempts
     SET status = 'expired', updated_at = NOW()
     WHERE request_id = $1
       AND status IN ('creating', 'pending')
       AND expires_at <= NOW()`,
    [offer.request_id]
  );

  const reserved = await sql.query(
    `INSERT INTO payment_checkout_attempts
       (request_id, proposal_id, requester_id, status, offer_amount,
        commission_rate_bps, commission_amount, total_amount,
        requester_terms_version, requester_terms_accepted_at, expires_at)
     SELECT $1, $2, $3, 'creating', $4, $5, $6, $7, $8, NOW(),
            NOW() + INTERVAL '30 minutes'
     WHERE EXISTS (
       SELECT 1
       FROM requests r
       WHERE r.request_id = $1
         AND r.user_id = $3
         AND r.status = 'open'
         AND (r.needed_by IS NULL
              OR r.needed_by >= (NOW() AT TIME ZONE 'Europe/Warsaw')::date)
     )
       AND NOT EXISTS (
       SELECT 1
       FROM payment_checkout_attempts
       WHERE request_id = $1
         AND status IN ('creating', 'pending')
         AND expires_at > NOW()
     )
       AND NOT EXISTS (
         SELECT 1
         FROM transactions t
         JOIN proposals p ON p.proposal_id = t.proposal_id
         WHERE p.request_id = $1
           AND t.funding_status IN (
             'checkout_pending', 'funded', 'delivered',
             'disputed', 'payout_pending', 'refund_pending'
           )
       )
     ON CONFLICT (request_id)
       WHERE status IN ('creating', 'pending')
       DO NOTHING
     RETURNING attempt_id, expires_at`,
    [
      offer.request_id,
      proposalId,
      requesterId,
      groszToDecimal(price.offerAmountGrosz),
      1000,
      groszToDecimal(price.commissionAmountGrosz),
      groszToDecimal(price.totalAmountGrosz),
      PAYMENT_TERMS_VERSION,
    ]
  );

  if (!reserved.length) {
    const active = await sql.query(
      `SELECT attempt_id, proposal_id, expires_at, offer_amount,
              commission_amount, total_amount, status, provider_reference
       FROM payment_checkout_attempts
       WHERE request_id = $1
         AND requester_id = $2
         AND status IN ('creating', 'pending')
         AND expires_at > NOW()
       LIMIT 1`,
      [offer.request_id, requesterId]
    );
    if (active.length) {
      const attempt = active[0];
      if (
        Number(attempt.proposal_id) === proposalId &&
        attempt.status === 'pending' &&
        typeof attempt.provider_reference === 'string' &&
        attempt.provider_reference.startsWith('simulation-checkout-')
      ) {
        return attemptResponse(attempt as SimulationAttempt);
      }
      throw new SimulationError(
        'A checkout is already being created or reserved for this need. Refresh in a moment.',
        409
      );
    }
    throw new SimulationError(
      'This need is no longer eligible for checkout, checkout is reserved, or another offer has already been funded.',
      409
    );
  }

  const attemptId = Number(reserved[0].attempt_id);
  const paymentReference = `simulation-link-${attemptId}`;
  const providerReference = `simulation-checkout-${attemptId}`;
  let expiresAt: string | undefined;
  try {
    const activated = await sql.query(
      `WITH updated AS (
         UPDATE payment_checkout_attempts
         SET status = 'pending',
             provider_payment_link_id = $2,
             provider_reference = $3,
             updated_at = NOW()
         WHERE attempt_id = $1 AND status = 'creating'
         RETURNING attempt_id, expires_at
       ),
       audit AS (
         INSERT INTO payment_audit_log
           (attempt_id, actor_id, event_type, details)
         SELECT attempt_id, $4, 'checkout_created',
                jsonb_build_object(
                  'provider', 'simulation',
                  'proposal_id', $5::integer,
                  'currency', 'PLN',
                  'offer_amount', $6::numeric,
                  'commission_amount', $7::numeric,
                  'total_amount', $8::numeric,
                  'terms_version', $9::text
                )
         FROM updated
         RETURNING audit_id
       )
       SELECT attempt_id, expires_at FROM updated`,
      [
        attemptId,
        paymentReference,
        providerReference,
        requesterId,
        proposalId,
        groszToDecimal(price.offerAmountGrosz),
        groszToDecimal(price.commissionAmountGrosz),
        groszToDecimal(price.totalAmountGrosz),
        PAYMENT_TERMS_VERSION,
      ]
    );
    if (!activated.length) {
      throw new Error('Unable to activate the simulated checkout reservation.');
    }
    expiresAt = new Date(activated[0].expires_at).toISOString();
  } catch (error) {
    await sql.query(
      `UPDATE payment_checkout_attempts
       SET status = 'failed', error_code = $2, updated_at = NOW()
       WHERE attempt_id = $1 AND status = 'creating'`,
      [
        attemptId,
        error instanceof Error
          ? error.message.slice(0, 120)
          : 'simulation_checkout_error',
      ]
    );
    throw error;
  }
  if (!expiresAt) {
    throw new Error('Unable to read the simulated checkout expiration.');
  }

  return {
    attempt_id: attemptId,
    proposal_id: proposalId,
    expires_at: expiresAt,
    price: {
      currency: price.currency,
      offer_amount: groszToDecimal(price.offerAmountGrosz),
      commission_amount: groszToDecimal(price.commissionAmountGrosz),
      total_amount: groszToDecimal(price.totalAmountGrosz),
      provider_payout: groszToDecimal(price.offerAmountGrosz),
    },
  };
}

export async function getPendingSimulationCheckout(
  sql: NeonSql,
  requesterId: number,
  requestId: number
) {
  assertSimulationEnabled();
  const rows = await sql.query(
    `SELECT a.attempt_id, a.proposal_id, a.expires_at, a.offer_amount,
            a.commission_amount, a.total_amount
     FROM payment_checkout_attempts a
     JOIN requests r ON r.request_id = a.request_id
     WHERE a.request_id = $1
       AND a.requester_id = $2
       AND r.user_id = $2
       AND r.status = 'open'
       AND (r.needed_by IS NULL
            OR r.needed_by >= (NOW() AT TIME ZONE 'Europe/Warsaw')::date)
       AND a.status = 'pending'
       AND a.expires_at > NOW()
       AND a.provider_reference LIKE 'simulation-checkout-%'
     LIMIT 1`,
    [requestId, requesterId]
  );
  return {
    attempt: rows.length ? attemptResponse(rows[0] as SimulationAttempt) : null,
  };
}

export async function resolveSimulationCheckout(
  sql: NeonSql,
  requesterId: number,
  attemptId: number,
  outcome: SimulationOutcome
) {
  assertSimulationEnabled();
  const attempts = await sql.query(
    `SELECT attempt_id, requester_id, total_amount, status,
            provider_payment_link_id, capture_psp_reference
     FROM payment_checkout_attempts
    WHERE attempt_id = $1
      AND provider_reference LIKE 'simulation-checkout-%'`,
    [attemptId]
  );
  if (!attempts.length) {
    throw new SimulationError('Checkout attempt not found.', 404);
  }
  const attempt = attempts[0] as {
    attempt_id: number;
    requester_id: number;
    total_amount: string;
    status: string;
    provider_payment_link_id: string | null;
    capture_psp_reference: string | null;
  };
  if (Number(attempt.requester_id) !== requesterId) {
    throw new SimulationError(
      'Only the requester can resolve this checkout.',
      403
    );
  }

  if (outcome === 'success') {
    const capturedGrosz = parsePlnToGrosz(attempt.total_amount);
    if (capturedGrosz === null) {
      throw new SimulationError(
        'The simulated checkout amount is invalid.',
        409
      );
    }
    const captureReference = `simulation-capture-${attemptId}`;
    const result = await applySuccessfulCheckoutCapture(sql, {
      attemptId,
      capturedGrosz,
      captureReference,
      paymentReference:
        attempt.provider_payment_link_id || `simulation-link-${attemptId}`,
      provider: 'simulation',
      actorId: requesterId,
    });
    if (result === 'not_eligible') {
      throw new SimulationError(
        'This checkout is no longer eligible for simulated payment success.',
        409
      );
    }
    return {
      attempt_id: attemptId,
      outcome,
      status: 'funded',
      idempotent: result === 'already_funded',
    };
  }

  const targetStatus = outcome === 'failure' ? 'failed' : 'cancelled';
  if (attempt.status === targetStatus) {
    return {
      attempt_id: attemptId,
      outcome,
      status: targetStatus,
      idempotent: true,
    };
  }
  if (attempt.status !== 'pending') {
    throw new SimulationError('This checkout is no longer pending.', 409);
  }

  const changed = await sql.query(
    `WITH updated AS (
       UPDATE payment_checkout_attempts
       SET status = $2, updated_at = NOW()
       WHERE attempt_id = $1
         AND requester_id = $3
         AND status = 'pending'
         AND expires_at > NOW()
       RETURNING attempt_id
     ),
     audit AS (
       INSERT INTO payment_audit_log
         (attempt_id, actor_id, event_type, details)
       SELECT attempt_id, $3, $4,
              jsonb_build_object('provider', 'simulation', 'outcome', $5)
       FROM updated
       RETURNING audit_id
     )
     SELECT attempt_id FROM updated`,
    [
      attemptId,
      targetStatus,
      requesterId,
      `simulation_checkout_${outcome}`,
      outcome,
    ]
  );
  if (!changed.length) {
    throw new SimulationError(
      'This checkout has expired or is no longer pending.',
      409
    );
  }
  return {
    attempt_id: attemptId,
    outcome,
    status: targetStatus,
    idempotent: false,
  };
}
