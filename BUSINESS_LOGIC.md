# Marketplace Business Logic

## One account, two possible roles

People do not have a permanent buyer or seller role. Anyone can post a need
and make an offer on another person's need:

- The person who posts a need is its **requester**.
- People who respond with offers are **providers** for that need.
- The same participant can be a requester in one exchange and a provider in
  another.

## Need and offer flow

1. An authenticated participant posts a need with a title, category, and
    description. They may also add a photo/reference URL, whole-PLN budget
    range, quantity, condition, general city/region, fulfillment method, and
    needed-by date.
2. Other authenticated participants can browse open needs and submit offers.
   An offer describes the provider's price, estimated time, approach and terms,
   and optional portfolio.
3. The requester compares offers against their own requirements. The platform
   does not rank offers or automatically choose the lowest price.
4. The requester can accept exactly one pending offer or reject offers
   individually. Accepting one offer rejects all other pending offers and
   closes the need to new offers.
5. An open need with a needed-by date expires at the end of that date in
    `Europe/Warsaw`. Expired needs are hidden from public browsing and cannot
    receive offers or begin checkout. Expiration does not interrupt funded work.

## Funded offer, delivery, and settlement

1. A provider submits a price, whole-calendar-day delivery period, and per-deal
   payment terms consent. The delivery period and consent are bound to that
   offer.
2. Before checkout, the requester sees the offer price, 10% platform
   commission, total PLN charge, provider payout, and delivery period, then
   records consent to the same per-deal terms.
3. Checkout reserves one offer for 30 minutes. A reservation does not accept
   the offer, close the need, reject competing offers, or enable messages.
   Failed or expired checkout leaves the need open and permits retry.
4. In the Adyen payment mode, only a verified Adyen capture notification can
   fund an offer. In explicit development-only simulation mode, the requester
   may instead choose a simulated payment outcome. A simulated success follows
   the same server-side eligibility and atomic offer transition, but moves no
   real money. Success accepts that offer, rejects pending competitors, closes
   the need to new offers, records the PLN amounts and terms consents, and
   enables messaging for the requester and selected provider.
5. The provider explicitly starts work, then marks it delivered. The delivery
   deadline is calculated from capture using the Europe/Warsaw calendar.
6. Delivery begins a seven-calendar-day requester review period. The requester
   can accept delivery, which requests a full provider payout, or reject it by
   opening a dispute. A day-5 reminder is recorded as an in-app notification.
   No requester response by the deadline requests the same full payout.
7. Before work starts, either participant may cancel for a full refund.
   Rejection, post-start cancellation, and missed delivery can open a dispute.
   The other participant has seven calendar days to respond; a non-response
   moves the case to administrator review rather than deciding it.
8. An administrator who is not a participant records a reasoned decision for
   either a full requester refund (including the commission) or a full
   provider payout (retaining the commission). No partial settlement is
   supported.
9. In the Adyen mode, a deal is complete only after the payment provider
   confirms provider payout. In local simulation mode, eligible payout and
   refund operations are recorded as completed in the development database
   without moving money. A refunded deal is cancelled and cannot be reviewed as
   completed work. Requester-to-provider reviews remain limited to paid-out
   deals.

## Statuses

- Need: `open` → `in_progress` → `done`, or `expired` before selection, or
  `cancelled` after refund
- Offer: `pending` → `accepted` or `rejected`
- Checkout: `creating` → `pending` → `funded`, or `expired`/`failed`/`cancelled`
- Funding: `legacy` (historical off-platform) → read-only; new deals progress
  through `funded`, `delivered`, `disputed`, `payout_pending`/`refund_pending`,
  then `paid_out`/`refunded`
- Work: `not_started` → `started` → `delivered` → `completed`

The requester owns the need and chooses the offer. The provider controls work
start and delivery reports. In Adyen mode, the payment provider confirms
capture, refund, and payout outcomes. In local simulation mode, the server
records simulated outcomes only in development. An authorized, non-participant
administrator decides disputes; neither party can decide their own case.

## Implementation notes

- Existing database fields named `seller_id`, `buyer_id`, and `proposal_id`
  are retained for compatibility; in the workflow they refer to the offer's
  provider, the need's requester, and the offer itself.
- Existing external-payment records remain tagged `legacy`; they cannot start
  PSP refunds or payouts and are never represented as PSP-confirmed.
- The provisional sandbox PSP target is Adyen for Platforms. Payment
  processing is disabled unless explicitly enabled with server-side
  configuration. Live use additionally requires PSP onboarding, documented
  capability confirmation, and Polish legal/accounting approval.
- Local simulation requires `PAYMENTS_MODE=simulation` and
  `NEXT_PUBLIC_PAYMENTS_MODE=simulation` while running in development, and
  must use a non-production database. It makes no PSP calls; Redux stores
  volatile UI state while the database remains authoritative. Simulation
  records use `psp_provider='simulation'` and are not real payments.
- Dispute evidence is stored privately in the application database, with
  participant/admin authorization. Storage capacity and evidence retention
  still require a production policy.
- Protected scheduled routes expire overdue open needs independently of payment
  availability, and process payment reminders, checkout reservations, timeout
  payouts, and recorded settlement retries.
- The interface uses role-neutral terms such as “need,” “offer,” “requester,”
  and “provider.” Old buyer/seller-specific page URLs redirect to the neutral
  routes where possible.
- Need creation and need detail field requirements are documented in
  [specs/need-fields-and-accessibility.md](./specs/need-fields-and-accessibility.md).

## Redux payment-workflow guide

For the detailed explanation of how Redux state maps to requester/provider
actions, API calls, server authorization, and database-backed deal status, see
[REDUX_PAYMENT_WORKFLOW.md](./REDUX_PAYMENT_WORKFLOW.md).
