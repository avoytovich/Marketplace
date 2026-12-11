import type { neon } from '@neondatabase/serverless';
import {
  getAdyenConfig,
  requestAdyenPayout,
  requestAdyenRefund,
} from './adyen.ts';
import { getPaymentProviderMode, isSimulationModeEnabled } from './mode.ts';
import { parsePlnToGrosz } from './pricing.ts';

type NeonSql = ReturnType<typeof neon<false, false>>;
export type PaymentOperationType = 'payout' | 'refund';

async function completeSimulationOperation(
  sql: NeonSql,
  transactionId: number,
  operationType: PaymentOperationType,
  idempotencyKey: string
): Promise<boolean> {
  const providerReference = `simulation-${operationType}-${transactionId}`;
  if (operationType === 'payout') {
    const rows = await sql.query(
      `WITH changed AS (
         UPDATE transactions AS target
         SET funding_status = 'paid_out',
             payment_status = 'completed',
             work_status = 'completed',
             payout_reference = $3,
             settled_at = NOW()
         WHERE target.transaction_id = $1
           AND target.psp_provider = 'simulation'
           AND target.funding_status = 'payout_pending'
           AND EXISTS (
             SELECT 1 FROM payment_operations o
             WHERE o.transaction_id = target.transaction_id
               AND o.operation_type = 'payout'
               AND o.idempotency_key = $2
               AND o.status IN ('pending', 'failed')
           )
         RETURNING transaction_id, proposal_id, requester_id, provider_id
       ),
       completed_operation AS (
         UPDATE payment_operations o
         SET status = 'completed', provider_reference = $3,
             error_code = NULL, updated_at = NOW()
         FROM changed c
         WHERE o.transaction_id = c.transaction_id
           AND o.operation_type = 'payout'
           AND o.idempotency_key = $2
           AND o.status IN ('pending', 'failed')
         RETURNING o.transaction_id
       ),
       completed_need AS (
         UPDATE requests r
         SET status = 'done'
         FROM changed c
         JOIN completed_operation o ON o.transaction_id = c.transaction_id
         JOIN proposals p ON p.proposal_id = c.proposal_id
         WHERE r.request_id = p.request_id
           AND r.status = 'in_progress'
         RETURNING r.request_id
       ),
       resolved_disputes AS (
         UPDATE payment_disputes d
         SET status = 'resolved', updated_at = NOW()
         FROM changed c
         JOIN completed_operation o ON o.transaction_id = c.transaction_id
         WHERE d.transaction_id = c.transaction_id
           AND d.status = 'decision_recorded'
         RETURNING d.dispute_id
       ),
       notifications AS (
         INSERT INTO payment_notifications
           (transaction_id, user_id, notification_type, message)
         SELECT c.transaction_id, participant.user_id,
                'provider_payout_confirmed',
                'The simulated provider payout was confirmed and the deal is complete.'
         FROM changed c
         JOIN completed_operation o ON o.transaction_id = c.transaction_id
         CROSS JOIN LATERAL (
           VALUES (c.requester_id), (c.provider_id)
         ) AS participant(user_id)
         ON CONFLICT (transaction_id, user_id, notification_type) DO NOTHING
         RETURNING notification_id
       ),
       audit AS (
         INSERT INTO payment_audit_log
           (transaction_id, event_type, details)
         SELECT c.transaction_id, 'provider_payout_confirmed',
                jsonb_build_object(
                  'provider', 'simulation',
                  'provider_reference', $3
                )
         FROM changed c
         JOIN completed_operation o ON o.transaction_id = c.transaction_id
         RETURNING audit_id
       )
       SELECT c.transaction_id
       FROM changed c
       JOIN completed_operation o ON o.transaction_id = c.transaction_id`,
      [transactionId, idempotencyKey, providerReference]
    );
    return rows.length > 0;
  }

  const rows = await sql.query(
    `WITH changed AS (
       UPDATE transactions AS target
       SET funding_status = 'refunded',
           payment_status = 'failed',
           refund_reference = $3,
           settled_at = NOW()
       WHERE target.transaction_id = $1
         AND target.psp_provider = 'simulation'
         AND target.funding_status = 'refund_pending'
         AND EXISTS (
           SELECT 1 FROM payment_operations o
           WHERE o.transaction_id = target.transaction_id
             AND o.operation_type = 'refund'
             AND o.idempotency_key = $2
             AND o.status IN ('pending', 'failed')
         )
       RETURNING transaction_id, proposal_id, checkout_attempt_id,
                 psp_capture_reference
     ),
     completed_operation AS (
       UPDATE payment_operations o
       SET status = 'completed', provider_reference = $3,
           error_code = NULL, updated_at = NOW()
       FROM changed c
       WHERE o.transaction_id = c.transaction_id
         AND o.operation_type = 'refund'
         AND o.idempotency_key = $2
         AND o.status IN ('pending', 'failed')
       RETURNING o.transaction_id
     ),
     cancelled_needs AS (
       UPDATE requests r
       SET status = 'cancelled'
       FROM changed c
       JOIN completed_operation o ON o.transaction_id = c.transaction_id
       JOIN proposals p ON p.proposal_id = c.proposal_id
       WHERE r.request_id = p.request_id
       RETURNING r.request_id
     ),
     refunded_attempts AS (
       UPDATE payment_checkout_attempts a
       SET status = 'refunded', refund_reference = $3, updated_at = NOW()
       FROM changed c
       JOIN completed_operation o ON o.transaction_id = c.transaction_id
       WHERE a.attempt_id = c.checkout_attempt_id
       RETURNING a.attempt_id
     ),
     resolved_disputes AS (
       UPDATE payment_disputes d
       SET status = 'resolved', updated_at = NOW()
       FROM changed c
       JOIN completed_operation o ON o.transaction_id = c.transaction_id
       WHERE d.transaction_id = c.transaction_id
         AND d.status = 'decision_recorded'
         AND d.admin_decision = 'full_refund'
       RETURNING d.dispute_id
     ),
     audit AS (
       INSERT INTO payment_audit_log
         (transaction_id, event_type, details)
       SELECT c.transaction_id, 'requester_refund_confirmed',
              jsonb_build_object(
                'provider', 'simulation',
                'provider_reference', $3
              )
       FROM changed c
       JOIN completed_operation o ON o.transaction_id = c.transaction_id
       RETURNING audit_id
     )
     SELECT c.transaction_id
     FROM changed c
     JOIN completed_operation o ON o.transaction_id = c.transaction_id`,
    [transactionId, idempotencyKey, providerReference]
  );
  return rows.length > 0;
}

export async function executeLateCaptureRefund(
  sql: NeonSql,
  attemptId: number,
  capturedGrosz: number
): Promise<'submitted' | 'already_submitted' | 'review_required'> {
  if (getPaymentProviderMode() !== 'adyen') {
    throw new Error('Adyen late-capture refunds are unavailable in this mode.');
  }
  const rows = await sql.query(
    `SELECT a.attempt_id, a.offer_amount, a.commission_amount,
            a.total_amount, a.status, a.capture_psp_reference,
            a.refund_reference, a.refund_attempt_count,
            p.seller_id, pa.balance_account_id
     FROM payment_checkout_attempts a
     JOIN proposals p ON p.proposal_id = a.proposal_id
     JOIN payment_provider_accounts pa ON pa.user_id = p.seller_id
     WHERE a.attempt_id = $1 AND pa.provider = 'adyen'`,
    [attemptId]
  );
  if (!rows.length) throw new Error('Checkout attempt has no Adyen payout account.');

  const attempt = rows[0] as {
    attempt_id: number;
    offer_amount: string;
    commission_amount: string;
    total_amount: string;
    status: string;
    capture_psp_reference: string | null;
    refund_reference: string | null;
    refund_attempt_count: number;
    balance_account_id: string;
  };
  if (
    !attempt.capture_psp_reference ||
    !['pending', 'expired', 'refund_required', 'refund_pending'].includes(attempt.status)
  ) {
    throw new Error('Checkout attempt is not eligible for a late-capture refund.');
  }
  if (attempt.status === 'refund_pending' && attempt.refund_reference) {
    return 'already_submitted';
  }
  if (attempt.refund_attempt_count >= 5) {
    throw new Error('Late-capture refund requires administrator review.');
  }

  const expectedGrosz = parsePlnToGrosz(attempt.total_amount);
  const offerGrosz = parsePlnToGrosz(attempt.offer_amount);
  const commissionGrosz = parsePlnToGrosz(attempt.commission_amount);
  if (
    expectedGrosz === null ||
    offerGrosz === null ||
    commissionGrosz === null ||
    expectedGrosz !== capturedGrosz
  ) {
    await sql.query(
      `UPDATE payment_checkout_attempts
       SET status = 'capture_review_required',
           error_code = 'captured_amount_mismatch',
           updated_at = NOW()
       WHERE attempt_id = $1`,
      [attemptId]
    );
    await sql.query(
      `INSERT INTO payment_audit_log
         (attempt_id, event_type, details)
       VALUES ($1, 'capture_amount_mismatch', $2::jsonb)`,
      [
        attemptId,
        JSON.stringify({ captured_grosz: capturedGrosz, expected_grosz: expectedGrosz }),
      ]
    );
    return 'review_required';
  }

  const refundReference = `late-refund-${attemptId}`;
  await sql.query(
    `UPDATE payment_checkout_attempts
     SET status = 'refund_pending',
         refund_attempt_count = refund_attempt_count + 1,
         updated_at = NOW()
     WHERE attempt_id = $1`,
    [attemptId]
  );
  try {
    const config = getAdyenConfig();
    const refund = await requestAdyenRefund(
      config,
      attempt.capture_psp_reference,
      refundReference,
      capturedGrosz,
      [
        {
          amount: { currency: 'PLN', value: offerGrosz },
          type: 'BalanceAccount',
          account: attempt.balance_account_id,
          reference: `bsh-provider-${attemptId}`,
        },
        {
          amount: { currency: 'PLN', value: commissionGrosz },
          type: 'Commission',
          reference: `bsh-commission-${attemptId}`,
        },
      ],
      refundReference
    );
    await sql.query(
      `UPDATE payment_checkout_attempts
       SET refund_reference = $2, error_code = NULL, updated_at = NOW()
       WHERE attempt_id = $1`,
      [attemptId, refund.pspReference]
    );
    return 'submitted';
  } catch (error) {
    await sql.query(
      `UPDATE payment_checkout_attempts
       SET error_code = $2, updated_at = NOW()
       WHERE attempt_id = $1`,
      [
        attemptId,
        error instanceof Error ? error.message.slice(0, 120) : 'provider_error',
      ]
    );
    throw error;
  }
}

export async function executePaymentOperation(
  sql: NeonSql,
  transactionId: number,
  operationType: PaymentOperationType
): Promise<'submitted' | 'completed'> {
  const rows = await sql.query(
    `SELECT t.transaction_id, t.funding_status, t.currency, t.total_amount,
            t.amount, t.psp_capture_reference, t.checkout_attempt_id,
            t.provider_id, t.psp_provider, a.balance_account_id, a.transfer_instrument_id,
            a.provider, a.onboarding_status, a.payouts_enabled
     FROM transactions t
     LEFT JOIN payment_provider_accounts a
       ON a.user_id = t.provider_id AND a.provider = 'adyen'
     WHERE t.transaction_id = $1`,
    [transactionId]
  );
  if (!rows.length) throw new Error('Payment operation transaction was not found.');

  const transaction = rows[0] as {
    transaction_id: number;
    funding_status: string;
    currency: string;
    total_amount: string;
    amount: string;
    psp_capture_reference: string | null;
    checkout_attempt_id: number;
    provider_id: number;
    psp_provider: string | null;
    balance_account_id: string | null;
    transfer_instrument_id: string | null;
    provider: string | null;
    onboarding_status: string | null;
    payouts_enabled: boolean | null;
  };
  const providerMode = getPaymentProviderMode();
  if (
    transaction.psp_provider === 'simulation' &&
    (!isSimulationModeEnabled() || providerMode !== 'simulation')
  ) {
    throw new Error('Simulated payment records are unavailable in this mode.');
  }
  const requiredStatus =
    operationType === 'payout' ? 'payout_pending' : 'refund_pending';
  if (
    transaction.currency !== 'PLN' ||
    transaction.funding_status !== requiredStatus
  ) {
    throw new Error('Payment is not in a state eligible for settlement.');
  }
  if (
    transaction.psp_provider === 'simulation' &&
    providerMode === 'simulation'
  ) {
    const idempotencyKey = `${operationType}-${transactionId}`;
    await sql.query(
      `INSERT INTO payment_operations
         (transaction_id, operation_type, idempotency_key, status)
       VALUES ($1, $2, $3, 'pending')
       ON CONFLICT (transaction_id, operation_type) DO NOTHING`,
      [transactionId, operationType, idempotencyKey]
    );
    const operations = await sql.query(
      `SELECT status, idempotency_key, attempt_count
       FROM payment_operations
       WHERE transaction_id = $1 AND operation_type = $2`,
      [transactionId, operationType]
    );
    if (!operations.length) throw new Error('Payment operation was not recorded.');
    if (operations[0].status === 'completed') return 'completed';
    if (Number(operations[0].attempt_count) >= 5) {
      throw new Error('Payment operation requires administrator review.');
    }
    await sql.query(
      `UPDATE payment_operations
       SET attempt_count = attempt_count + 1, updated_at = NOW()
       WHERE transaction_id = $1 AND operation_type = $2`,
      [transactionId, operationType]
    );
    const completed = await completeSimulationOperation(
      sql,
      transactionId,
      operationType,
      idempotencyKey
    );
    if (!completed) {
      throw new Error('Simulated settlement is no longer eligible.');
    }
    return 'completed';
  }
  if (
    transaction.psp_provider !== 'adyen' ||
    providerMode !== 'adyen' ||
    transaction.provider !== 'adyen' ||
    transaction.onboarding_status !== 'active'
  ) {
    throw new Error('Payment provider is not active for this transaction.');
  }
  if (!transaction.balance_account_id) {
    throw new Error('Provider payment account is not configured.');
  }

  const idempotencyKey = `${operationType}-${transactionId}`;
  await sql.query(
    `INSERT INTO payment_operations
       (transaction_id, operation_type, idempotency_key, status)
     VALUES ($1, $2, $3, 'pending')
     ON CONFLICT (transaction_id, operation_type) DO NOTHING`,
    [transactionId, operationType, idempotencyKey]
  );

  const operations = await sql.query(
    `SELECT status, idempotency_key, attempt_count
     FROM payment_operations
     WHERE transaction_id = $1 AND operation_type = $2`,
    [transactionId, operationType]
  );
  if (!operations.length) throw new Error('Payment operation was not recorded.');
  if (operations[0].status === 'completed') return 'completed';
  if (Number(operations[0].attempt_count) >= 5) {
    throw new Error('Payment operation requires administrator review.');
  }
  await sql.query(
    `UPDATE payment_operations
     SET attempt_count = attempt_count + 1, updated_at = NOW()
     WHERE transaction_id = $1 AND operation_type = $2`,
    [transactionId, operationType]
  );

  try {
    const config = getAdyenConfig();
    if (operationType === 'payout') {
      if (!transaction.payouts_enabled || !transaction.transfer_instrument_id) {
        throw new Error('Provider payout account is not ready.');
      }
      const amountGrosz = parsePlnToGrosz(transaction.amount);
      if (amountGrosz === null) throw new Error('Invalid provider payout amount.');
      const payout = await requestAdyenPayout(
        config,
        {
          amountGrosz,
          balanceAccountId: transaction.balance_account_id,
          transferInstrumentId: transaction.transfer_instrument_id,
          reference: idempotencyKey,
        },
        idempotencyKey
      );
      await sql.query(
        `UPDATE payment_operations
         SET status = 'submitted', provider_reference = $2,
             error_code = NULL, updated_at = NOW()
         WHERE transaction_id = $1
           AND operation_type = 'payout'
           AND status <> 'completed'`,
        [transactionId, payout.id]
      );
      await sql.query(
        `UPDATE transactions
         SET payout_reference = $2
         WHERE transaction_id = $1 AND funding_status = 'payout_pending'`,
        [transactionId, payout.id]
      );
      return 'submitted';
    }

    if (!transaction.psp_capture_reference) {
      throw new Error('Payment has no PSP capture reference.');
    }
    const totalGrosz = parsePlnToGrosz(transaction.total_amount);
    const offerGrosz = parsePlnToGrosz(transaction.amount);
    if (totalGrosz === null || offerGrosz === null) {
      throw new Error('Invalid refund amounts.');
    }
    const commissionGrosz = totalGrosz - offerGrosz;
    const refund = await requestAdyenRefund(
      config,
      transaction.psp_capture_reference,
      idempotencyKey,
      totalGrosz,
      [
        {
          amount: { currency: 'PLN', value: offerGrosz },
          type: 'BalanceAccount',
          account: transaction.balance_account_id,
          reference: `bsh-provider-${transaction.checkout_attempt_id}`,
        },
        {
          amount: { currency: 'PLN', value: commissionGrosz },
          type: 'Commission',
          reference: `bsh-commission-${transaction.checkout_attempt_id}`,
        },
      ],
      idempotencyKey
    );
    await sql.query(
      `UPDATE payment_operations
       SET status = 'submitted', provider_reference = $2,
           error_code = NULL, updated_at = NOW()
       WHERE transaction_id = $1
         AND operation_type = 'refund'
         AND status <> 'completed'`,
      [transactionId, refund.pspReference]
    );
    await sql.query(
      `UPDATE transactions
       SET refund_reference = $2
       WHERE transaction_id = $1 AND funding_status = 'refund_pending'`,
      [transactionId, refund.pspReference]
    );
    return 'submitted';
  } catch (error) {
    await sql.query(
      `UPDATE payment_operations
       SET status = 'failed', error_code = $3, updated_at = NOW()
       WHERE transaction_id = $1 AND operation_type = $2`,
      [
        transactionId,
        operationType,
        error instanceof Error ? error.message.slice(0, 120) : 'provider_error',
      ]
    );
    throw error;
  }
}
