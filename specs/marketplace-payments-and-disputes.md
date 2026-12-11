# Marketplace Payments and Disputes

**Status: Behavioral requirements approved by user on 2026-12-10; source of
truth for implementation. Adyen for Platforms is only a provisional sandbox
target, not a user or production-provider approval.**

## Problem and intended outcome

BuySellHub currently records an off-platform payment after an offer is accepted.
The requester pays the provider directly, and the provider self-confirms receipt.
This does not let the platform gate work on funded payment or manage delivery,
refunds, and payouts.

Replace that record-only process with a marketplace payment flow. The requester
funds the accepted offer through a Polish-available payment service provider
(PSP). The PSP-supported arrangement holds settlement while work is performed.
After delivery, the platform releases payment to the provider or refunds the
requester under the rules below.

The platform must not claim to provide escrow or directly custody funds unless
the selected PSP and qualified Polish legal review confirm that arrangement is
available and compliant.

## Actors and permissions

- **Requester:** the owner of the need. Selects an offer, pays, accepts
  delivery, or opens a dispute.
- **Provider:** the author of an offer. Accepts the per-deal terms, starts and
  delivers work, and may respond to a dispute.
- **Administrator:** a platform user with the `admin` role. Reviews disputes
  and records one of the permitted settlement decisions.
- **PSP:** processes checkout, capture, refund, and provider payout. PSP
  callbacks are authenticated by provider signature, not by a user session.

All participant and administrator permissions must be enforced by server-side
routes. Only the requester and provider on the funded offer and authorized
administrators can view its private dispute material. Neither participant may
decide their own dispute.

## Agreed payment and consent rules

- The initial market is Poland; all deal amounts are in PLN.
- The requester is charged the accepted offer price plus a platform commission
  of 10% of that price. The provider's gross payout is the full offer price.
- PSP processing and payout costs are absorbed by the platform commission and
  are not added as a separate charge to the requester.
- A full refund returns both the offer price and commission. If the PSP does
  not return its fees, the platform bears those costs.
- The provider accepts the per-deal payment, payout, refund, and dispute terms
  when submitting the offer. The requester accepts those terms before starting
  checkout. Record each consent's user, terms version, and timestamp.
- The payment currency, price, commission rate, commission amount, total
  requester charge, and provider payout amount must be shown before requester
  consent and checkout.
- Do not collect or store card details. Use a PSP-hosted or PSP-tokenized
  payment flow.

## User and transaction flow

### 1. Provider submits an offer

The provider submits an offer and accepts the current per-deal terms. The
provider specifies the delivery period in whole calendar days. The value is
bound to the submitted offer; it is not editable after requester checkout
begins.

### 2. Requester chooses an offer and checks out

The requester selects one pending offer and accepts the current per-deal terms.
The UI shows the offer price, 10% commission, total PLN charge, provider payout,
and delivery period before payment.

**Provisional checkout-concurrency rule:** Starting checkout creates a
30-minute reservation for that need and offer. The reservation does not mark
the offer accepted, close the need, reject competing offers, or unlock
messaging. A second checkout for another offer on the same need cannot begin
while the reservation is active. Failed or abandoned checkout releases the
reservation; the need and offers remain open and the requester may retry.

If a PSP reports a successful capture after the reservation expired or after a
different offer was funded, do not accept that offer. Reconcile and refund the
late charge, and notify the requester. Checkout creation, callbacks, refunds,
and retries must be idempotent.

### 3. Payment succeeds or fails

Only a verified PSP success callback may confirm payment. Once payment is
successfully captured and the reservation is still valid, the platform
atomically:

1. marks the selected offer accepted;
2. rejects other pending offers and closes the need to new offers;
3. records the funded transaction and its amounts/currency; and
4. unlocks messaging for the requester and selected provider.

The provider may start work only after this funded state is reached. A declined,
failed, or abandoned checkout must not accept the offer, reject competitors,
close the need, or unlock messaging. Show the requester a clear failure state
and allow a retry.

The PSP must support a compliant delayed-settlement/marketplace payout model.
The platform must not release funds merely because checkout succeeded.

### 4. Work starts and delivery is reviewed

**Provisional work-start rule:** The provider explicitly marks work started.
Record the start timestamp. Before that event, requester or provider
cancellation triggers a full refund of the requester charge. After work has
started, cancellation follows the dispute process.

The delivery deadline is derived from the agreed whole-calendar-day delivery
period starting at successful payment capture, using the `Europe/Warsaw`
calendar. A missed deadline allows the requester to open a non-delivery case.
It does not itself make an automatic refund or payout decision.

The provider marks work delivered and may submit private supporting evidence.
This starts the requester's seven-calendar-day review period. The requester may:

- **Accept:** immediately initiate payout of the full offer price to the
  provider. The platform retains the commission.
- **Reject with a reason and evidence:** open a dispute and pause automatic
  settlement.
- **Take no action:** send one reminder on day 5. At the end of day 7,
  automatically initiate payout of the full offer price to the provider; the
  platform retains the commission.

### 5. Dispute and settlement

A rejection, after-work-start cancellation, or missed delivery deadline can
open a dispute. Record the reason, evidence, and opening time. The provider has
seven calendar days from the dispute opening to respond with a reason and
supporting evidence. A provider's failure to respond does not silently decide
the case; an authorized administrator reviews the available information after
the response period.

The administrator must record a reasoned decision and choose exactly one
outcome:

1. **Full refund:** return the full requester charge, including commission.
   The platform absorbs any non-refundable PSP cost.
2. **Full provider payout:** pay the full offer price to the provider and
   retain the commission.

Partial refunds, split awards, and automatic dispute decisions are out of scope.
Administrator decisions are final within the platform in this version; this
does not purport to remove any rights available outside the platform.

### 6. Completion and reviews

The deal is complete only after the provider payout is confirmed by the PSP.
A fully refunded deal is canceled, not completed, and cannot be reviewed as
completed work. Preserve the existing requester-to-provider review behavior
only for provider-paid deals.

## Approved implementation defaults

The user approved this specification as written, including these defaults:

1. **Checkout reservation:** 30 minutes, without changing offer acceptance or
   competitor status; abandoned/failed reservations expire and permit retry.
2. **Delivery period:** require a whole-calendar-day period in the offer and
   derive the due time from successful capture, in the `Europe/Warsaw`
   calendar. This replaces reliance on the existing free-text estimate for
   automated deadline enforcement.
3. **Work-start boundary:** provider explicitly marks work started; capture
   alone does not end the pre-work cancellation refund rule.
4. **Reminder:** one reminder on day 5 of the requester's seven-day delivery
   review window.
5. **Evidence:** accept written reasons and private file attachments visible
   only to the case participants and administrators. A private storage
   provider, access control, and retention policy must be selected before
   production use.
6. **Appeals:** no additional in-platform appeal in this version; parties'
   external rights are not affected.

## Security, reliability, and edge cases

- Verify PSP webhook signatures against the raw request body and reject
  invalid signatures. Webhook routes must not rely on user-session middleware
  for provider authentication.
- Handle duplicate and out-of-order callbacks idempotently. Reconcile
  ambiguous PSP responses before creating another charge or transfer.
- Do not mark an offer funded, payout complete, or refund complete based only
  on a browser redirect or user-submitted status.
- Serialize competing offer checkouts per need. If a late charge cannot fund
  the offer because another offer has already won, refund the late charge.
- Keep payout/refund operations pending until PSP confirmation. Retry safely
  without duplicate transfers or refunds; surface unreconciled failures to an
  administrator.
- A dispute freezes automatic payout. Only an authorized administrator can
  decide it; only the PSP's confirmed result completes its refund/payout
  settlement.
- A non-response by the requester after delivery triggers automatic provider
  payout as specified. A non-response by the provider in a dispute does not
  trigger an automatic outcome.
- Use server-side participant checks for messages and evidence. Messaging is
  available only after successful capture for the selected offer.
- Persist a complete audit trail for consent, payment state changes, provider
  delivery/start events, requester decisions, dispute responses, admin
  decisions, PSP references, and settlement outcomes.

## Data, API, compatibility, and migration requirements

- Use additive database migrations and typed model updates for currency,
  offer-price/commission/total amounts, PSP references, checkout reservation,
  consent records, work/delivery timestamps, dispute evidence and response
  deadlines, admin decisions, and refund/payout state.
- Do not repurpose the existing external-payment `completed` value to imply a
  PSP charge or payout. Existing records remain read-only historical
  off-platform transactions; no refunds or payouts may be initiated for them.
- Enforce a single funded transaction per offer and at most one funded offer
  per need, including concurrent checkouts.
- Replace provider self-confirmation of outside payment with PSP-confirmed
  payment status.
- Preserve existing requester/provider ownership and review constraints;
  enforce all new rules at the API boundary.
- Add protected APIs for checkout, PSP webhook processing, provider work
  transitions, requester acceptance/rejection, evidence, and administrator
  dispute decisions. Exact route names and table layout are implementation
  details, but no client-only authorization is acceptable.
- Update `BUSINESS_LOGIC.md` after implementation so it describes this flow
  instead of the current off-platform flow.

## Out of scope

- Enabling live payments before the provisional PSP target is commercially
  approved, onboarded, and validated against the production gates below.
  Sandbox implementation against the provisional target does not imply
  provider or user approval of live processing.
- Enabling live payments before Polish legal/accounting review and PSP
  onboarding are complete.
- Holding funds in a platform-owned wallet or making legal claims of escrow
  without PSP and legal confirmation.
- Partial refunds, split awards, in-app appeals, automated dispute adjudication,
  and custom chargeback adjudication outside the PSP's own process.
- Storing card data or using real funds in tests.
- Changing the role-neutral need/offer model or introducing permanent buyer
  and seller identities.

## Acceptance criteria

1. Provider consent is recorded at offer submission with the exact terms
   version and timestamp; requester consent is recorded before checkout.
2. The requester sees the PLN offer price, 10% commission, total charge, and
   provider payout before payment.
3. Failed or abandoned checkout leaves the need open, all offers pending, and
   messaging locked; requester can retry after reservation release.
4. A valid successful PSP callback funds exactly one offer, closes competing
   offers, and unlocks messaging. Duplicate callbacks do not duplicate state
   changes or charges.
5. A late capture after reservation expiry or another offer's acceptance is
   not treated as an accepted deal and is refunded.
6. Requester acceptance of delivery and day-7 timeout initiate exactly one
   full provider payout; timeout reminder is sent on day 5.
7. Rejection, post-start cancellation, or non-delivery opens a dispute and
   prevents automatic payout. The provider response period is seven calendar
   days.
8. Only an authorized non-participant administrator can decide a dispute.
   Each decision is auditable and results in either the full requester refund
   or the full provider payout, never a partial settlement.
9. A full refund includes the commission; a provider payout retains it.
   Non-refundable PSP costs do not increase the requester's charge.
10. Messaging and private evidence are unavailable to non-participants.
11. Legacy external-payment records cannot trigger PSP refunds or payouts and
    are not represented as PSP-confirmed.
12. Focused tests cover permissions, concurrency, failures, duplicate and
    late callbacks, timeout behavior, dispute outcomes, and settlement retries.
    PSP integration tests use sandbox accounts only.

## Production and operational gates

- Research and approve a PSP whose Polish marketplace product supports PLN,
  provider onboarding/KYC, compliant delayed settlement, refunds, payouts,
  signed webhooks, idempotency, and chargeback handling.
- Obtain qualified Polish legal/accounting review of custody/settlement,
  consumer terms, commission/VAT, dispute policy, and evidence retention.
- Select private evidence storage and define retention/access policies.
- Keep live payment credentials out of source control. Configure secrets and
  webhook endpoints only after PSP onboarding and compliance approval.
- Apply additive database migrations before enabling the payment UI or webhook
  routes in production.
