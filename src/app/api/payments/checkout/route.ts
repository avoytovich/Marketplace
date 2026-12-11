import { neon } from '@neondatabase/serverless';
import { NextRequest, NextResponse } from 'next/server';
import { getRouteUserId } from '@/utils/route-user';
import {
  createAdyenPaymentLink,
  getAdyenConfig,
} from '@/lib/payments/adyen';
import {
  calculateDealPrice,
  groszToDecimal,
  parsePlnToGrosz,
  PAYMENT_TERMS_VERSION,
} from '@/lib/payments/pricing';
import { getActivePaymentProvider } from '@/lib/payments/mode';
import {
  createSimulationCheckout,
  SimulationError,
} from '@/lib/payments/simulation';
import { isMissingDatabaseSchemaError } from '@/lib/payments/schema-readiness';

export async function POST(request: NextRequest) {
  const provider = getActivePaymentProvider();
  if (!provider) {
    return NextResponse.json(
      { message: 'Marketplace payments are unavailable in this environment.' },
      { status: 503 }
    );
  }

  const requesterId = getRouteUserId(request);
  if (!requesterId) {
    return NextResponse.json(
      { message: 'Authentication required' },
      { status: 401 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { message: 'Invalid request body' },
      { status: 400 }
    );
  }

  const proposalId = Number(body.proposal_id);
  if (
    !Number.isSafeInteger(proposalId) ||
    proposalId < 1 ||
    body.accept_terms !== true
  ) {
    return NextResponse.json(
      { message: 'Choose an offer and accept the current payment terms.' },
      { status: 400 }
    );
  }

  if (provider === 'simulation') {
    try {
      const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
      const checkout = await createSimulationCheckout(
        sql,
        requesterId,
        proposalId
      );
      return NextResponse.json(
        { mode: 'simulation', ...checkout },
        { status: 201 }
      );
    } catch (error) {
      if (error instanceof SimulationError) {
        return NextResponse.json({ message: error.message }, { status: error.status });
      }
      if (isMissingDatabaseSchemaError(error)) {
        return NextResponse.json(
          {
            message:
              'Marketplace payment schema is incomplete. Verify DATABASE_DATABASE_URL, run npm run db:migrate:marketplace, and try again.',
          },
          { status: 503 }
        );
      }
      console.error('Failed to create simulated checkout:', error);
      return NextResponse.json(
        { message: 'Unable to start simulated checkout.' },
        { status: 500 }
      );
    }
  }

  let config;
  try {
    config = getAdyenConfig();
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Payment provider is unavailable.';
    return NextResponse.json({ message }, { status: 503 });
  }

  const appUrl = process.env.APP_URL?.trim();
  if (!appUrl) {
    return NextResponse.json(
      { message: 'Payment return URL is not configured.' },
      { status: 503 }
    );
  }

  try {
    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    const eligible = await sql.query(
      `SELECT p.proposal_id, p.request_id, p.seller_id, p.price,
              p.delivery_days, p.provider_terms_version,
              r.user_id AS requester_id, a.balance_account_id
       FROM proposals p
       JOIN requests r ON r.request_id = p.request_id
       JOIN payment_provider_accounts a ON a.user_id = p.seller_id
       WHERE p.proposal_id = $1
         AND p.status = 'pending'
         AND p.delivery_days > 0
         AND p.provider_terms_version = $2
         AND p.provider_terms_accepted_at IS NOT NULL
         AND r.status = 'open'
         AND (r.needed_by IS NULL
              OR r.needed_by >= (NOW() AT TIME ZONE 'Europe/Warsaw')::date)
         AND r.user_id = $3
         AND a.provider = 'adyen'
         AND a.onboarding_status = 'active'
         AND a.payouts_enabled = TRUE
         AND a.transfer_instrument_id IS NOT NULL
       LIMIT 1`,
      [proposalId, PAYMENT_TERMS_VERSION, requesterId]
    );

    if (!eligible.length) {
      return NextResponse.json(
        {
          message:
            'This offer is unavailable for checkout. It must be pending, have current provider consent, and have an active verified payout account.',
        },
        { status: 409 }
      );
    }

    const offer = eligible[0] as {
      proposal_id: number;
      request_id: number;
      seller_id: number;
      price: string | number;
      delivery_days: number;
      requester_id: number;
      balance_account_id: string;
    };
    const offerAmountGrosz = parsePlnToGrosz(offer.price);
    if (offerAmountGrosz === null) {
      return NextResponse.json(
        { message: 'The offer has an invalid PLN amount.' },
        { status: 409 }
      );
    }
    const price = calculateDealPrice(offerAmountGrosz);
    const appBaseUrl = new URL(appUrl);
    if (
      appBaseUrl.username ||
      appBaseUrl.password ||
      (process.env.NODE_ENV === 'production' && appBaseUrl.protocol !== 'https:')
    ) {
      return NextResponse.json(
        { message: 'Payment return URL must be a secure application URL.' },
        { status: 503 }
      );
    }
    const returnUrl = new URL(
      `/needs/${offer.request_id}/offers`,
      appBaseUrl
    );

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
      const activeAttempts = await sql.query(
        `SELECT attempt_id, checkout_url, expires_at
         FROM payment_checkout_attempts
         WHERE request_id = $1
           AND requester_id = $2
           AND proposal_id = $3
           AND status = 'pending'
           AND expires_at > NOW()
         LIMIT 1`,
        [offer.request_id, requesterId, proposalId]
      );
      if (activeAttempts.length && activeAttempts[0].checkout_url) {
        return NextResponse.json({
          checkout_url: activeAttempts[0].checkout_url,
          expires_at: activeAttempts[0].expires_at,
          price: {
            currency: price.currency,
            offer_amount: groszToDecimal(price.offerAmountGrosz),
            commission_amount: groszToDecimal(price.commissionAmountGrosz),
            total_amount: groszToDecimal(price.totalAmountGrosz),
            provider_payout: groszToDecimal(price.offerAmountGrosz),
          },
        });
      }
      return NextResponse.json(
        {
          message:
            'This need is no longer eligible for checkout, checkout is reserved, or another offer has already been funded.',
        },
        { status: 409 }
      );
    }

    const attemptId = Number(reserved[0].attempt_id);
    const providerReference = `bsh-${attemptId}`;
    returnUrl.searchParams.set('payment', 'return');
    returnUrl.searchParams.set('attempt', String(attemptId));

    try {
      const link = await createAdyenPaymentLink(
        config,
        {
          amountGrosz: price.totalAmountGrosz,
          countryCode: 'PL',
          description: `BuySellHub offer ${proposalId}`,
          expiresAt: new Date(reserved[0].expires_at).toISOString(),
          reference: providerReference,
          returnUrl: returnUrl.toString(),
          splits: [
            {
              amount: {
                currency: 'PLN',
                value: price.offerAmountGrosz,
              },
              type: 'BalanceAccount',
              account: offer.balance_account_id,
              reference: `bsh-provider-${attemptId}`,
            },
            {
              amount: {
                currency: 'PLN',
                value: price.commissionAmountGrosz,
              },
              type: 'Commission',
              reference: `bsh-commission-${attemptId}`,
            },
          ],
        },
        `checkout-${attemptId}`,
        `user-${requesterId}`
      );

      await sql.query(
        `UPDATE payment_checkout_attempts
         SET status = 'pending',
             provider_payment_link_id = $2,
             provider_reference = $3,
             checkout_url = $4,
             updated_at = NOW()
         WHERE attempt_id = $1
           AND status = 'creating'`,
        [attemptId, link.id, link.reference, link.url]
      );
      await sql.query(
        `INSERT INTO payment_audit_log
           (attempt_id, actor_id, event_type, details)
         VALUES ($1, $2, 'checkout_created', $3::jsonb)`,
        [
          attemptId,
          requesterId,
          JSON.stringify({
            proposal_id: proposalId,
            currency: 'PLN',
            offer_amount: groszToDecimal(price.offerAmountGrosz),
            commission_amount: groszToDecimal(price.commissionAmountGrosz),
            total_amount: groszToDecimal(price.totalAmountGrosz),
            terms_version: PAYMENT_TERMS_VERSION,
          }),
        ]
      );

      return NextResponse.json({
        checkout_url: link.url,
        expires_at: reserved[0].expires_at,
        price: {
          currency: price.currency,
          offer_amount: groszToDecimal(price.offerAmountGrosz),
          commission_amount: groszToDecimal(price.commissionAmountGrosz),
          total_amount: groszToDecimal(price.totalAmountGrosz),
          provider_payout: groszToDecimal(price.offerAmountGrosz),
        },
      });
    } catch (error) {
      await sql.query(
        `UPDATE payment_checkout_attempts
         SET status = 'failed', error_code = $2, updated_at = NOW()
         WHERE attempt_id = $1
           AND status = 'creating'`,
        [
          attemptId,
          error instanceof Error ? error.message.slice(0, 120) : 'provider_error',
        ]
      );
      throw error;
    }
  } catch (error) {
    console.error('Failed to create checkout:', error);
    return NextResponse.json(
      { message: 'Unable to start checkout. No offer has been accepted.' },
      { status: 502 }
    );
  }
}
