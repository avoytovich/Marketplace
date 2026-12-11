# Stripe Connect Payment Integration

**Status: Draft for user approval.** This draft records Stripe as the user's
preferred test provider. It does not authorize implementation, live payment
processing, or a change to the already-approved payment lifecycle.

## Context

The approved marketplace payment specification defines the business lifecycle:
requester consent and checkout, provider work, delivery review, disputes, and
settlement. Adyen for Platforms was only a provisional sandbox target and its
test-account signup was unavailable to the user. The user has now selected
Stripe.

Stripe documents separate charges and transfers for Poland. With that flow,
the platform creates and owns the charge, the platform's balance bears Stripe
fees, refunds, and chargebacks, and provider transfers happen separately.
Stripe does not provide escrow. Its funds-segregation feature is private
preview and Poland is not listed as an available country.

## Proposed scope

- Replace the Adyen-specific sandbox integration with Stripe Connect.
- Preserve the approved deal rules: PLN, 10% commission, 30-minute checkout
  reservation, provider work-start event, seven-day requester review period,
  day-5 reminder, dispute response period, full-refund or full-provider-payout
  outcomes, and no partial settlement.
- Limit the initial integration to Stripe test mode. Live payments remain
  disabled until Stripe, legal/accounting, and operational gates below are
  satisfied.
- Do not add a simulated-payment bypass or allow a browser redirect to confirm
  payment.

## Proposed Stripe flow

1. The requester is redirected to Stripe-hosted Checkout for the server-
   calculated offer price plus commission in PLN.
2. The charge is created on the platform account using Connect separate
   charges and transfers. A stable transfer group links the payment and its
   eventual provider transfer.
3. Only a verified Stripe webhook confirming successful payment funds the
   marketplace transaction, accepts the offer, closes competing offers, and
   unlocks messaging. Checkout redirects are display-only.
4. The provider completes Stripe-hosted Connect onboarding. The application
   stores the connected-account identifier and verifies that the account is
   eligible to receive PLN transfers before enabling checkout.
5. On requester acceptance, timeout, or an administrator's full-payout
   decision, the platform creates an idempotent transfer for the offer price
   to the connected account. The platform retains the commission.
6. Track the transfer and the connected-account payout as distinct states.
   The transaction is complete only after the configured payout flow is
   confirmed by Stripe.
7. A full-refund decision issues a full refund of the requester charge before
   any provider transfer. If a transfer already exists, the integration must
   safely reverse it where possible and keep the case unresolved until Stripe
   confirms the refund and reversal.

## Security and reliability

- Verify Stripe webhook signatures against the unmodified request body with
  the endpoint signing secret.
- Persist Stripe event IDs and process duplicate and out-of-order events
  idempotently.
- Use Stripe idempotency keys for Checkout Session, refund, transfer, and
  transfer-reversal requests.
- Use the associated charge as the transfer's `source_transaction` where
  required to bind transfer availability to the requester payment.
- Keep Stripe secret keys and webhook signing secrets out of source control
  and browser responses.
- Use Stripe-hosted onboarding for identity verification; do not collect
  provider KYC documents in the application.

## Stripe-specific risks and production gates

- The Stripe flow holds funds in the platform's ordinary Stripe balance
  before transfer. Funds segregation is not listed as available in Poland;
  this flow must not be described as escrow or as a protected reserve.
- Stripe states that the platform is responsible for Stripe fees, refunds,
  and chargebacks in this charge type. Confirm that the 10% commission can
  absorb those costs.
- Stripe manual payouts to connected accounts have a 90-day limit for
  countries outside the documented exceptions. Confirm in writing whether
  Stripe permits the complete approved delivery/dispute timeline when funds
  remain in the platform balance, and ensure connected-account payout
  configuration complies with the limit.
- Obtain written Stripe confirmation for the Polish platform, PLN payment
  methods, connected-account onboarding and payouts, and this services
  marketplace business model.
- Obtain qualified Polish legal/accounting approval for retaining requester
  funds in the platform balance, marketplace terms, commission/VAT treatment,
  dispute process, chargeback responsibility, and evidence retention.
- Do not enable live keys or live charges until all gates are satisfied.

## Compatibility and migration

- Preserve all historical Adyen and legacy transaction references. Never
  reinterpret them as Stripe transactions or initiate Stripe settlement for
  them.
- Extend the provider/account and transaction records additively to store
  Stripe account, Checkout Session, PaymentIntent/Charge, transfer, refund,
  and payout references.
- Keep the migration idempotent and compatible with the existing lowercase
  application schema. Do not run historical uppercase table-creation
  migrations.
- Update administrator/provider account mapping screens to use Stripe
  connected-account onboarding and capability status rather than Adyen balance
  accounts and transfer instruments.

## Acceptance criteria

1. Stripe test Checkout shows the PLN offer price, 10% commission, and total.
2. Failed or abandoned Checkout leaves the offer pending and messaging locked.
3. A verified successful Stripe webhook funds one offer exactly once; duplicate
   webhooks do not duplicate transactions or charges.
4. Late successful payments after reservation expiry are refunded and do not
   accept the offer.
5. Provider onboarding and transfer eligibility are confirmed server-side
   before checkout is offered.
6. Requester acceptance and day-7 timeout create exactly one provider transfer;
   settlement remains pending until Stripe confirms the connected-account
   payout.
7. A dispute prevents automatic transfer. Admin decisions remain limited to
   full requester refund or full provider payout.
8. Refunds, transfers, reversals, and payout callbacks are idempotent and
   auditable.
9. Legacy transactions cannot trigger Stripe refunds, transfers, or payouts.
10. Tests cover permissions, reservation concurrency, failed/duplicate/late
    webhooks, dispute outcomes, idempotent refunds/transfers, and payout
    confirmation using Stripe test mode only.
11. Live payment configuration remains rejected unless the explicit live
    approval and production gates are satisfied.

## Open implementation choice

The proposed integration uses Stripe Connect-hosted onboarding and separate
charges and transfers. Confirm this approach before implementation. If Stripe
cannot approve the funds flow or the legal review rejects retaining funds in
the platform's ordinary balance, stop and evaluate another PSP instead of
weakening the approved marketplace payment protections.

## Official sources

- [Stripe Connect hosted Checkout and separate charges/transfers](https://docs.stripe.com/connect/separate-charges-and-transfers.md?platform=web&integration=checkout&ui=stripe-hosted)
- [Stripe Connect platform onboarding guide](https://docs.stripe.com/connect/interactive-platform-guide)
- [Stripe funds segregation availability and limitations](https://docs.stripe.com/connect/funds-segregation)
- [Stripe manual payouts and holding-period limits](https://docs.stripe.com/connect/manual-payouts)
- [Stripe connected-account payout management](https://docs.stripe.com/connect/manage-connected-account-payouts)
- [Stripe test account registration](https://dashboard.stripe.com/register)
