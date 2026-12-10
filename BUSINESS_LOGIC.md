# Marketplace Business Logic

## One account, two possible roles

People do not have a permanent buyer or seller role. Anyone can post a need
and make an offer on another person's need:

- The person who posts a need is its **requester**.
- People who respond with offers are **providers** for that need.
- The same participant can be a requester in one exchange and a provider in
  another.

## Need and offer flow

1. An authenticated participant posts a need with a title, category,
   requirements, and optional budget and location.
2. Other authenticated participants can browse open needs and submit offers.
   An offer describes the provider's price, estimated time, approach and terms,
   and optional portfolio.
3. The requester compares offers against their own requirements. The platform
   does not rank offers or automatically choose the lowest price.
4. The requester can accept exactly one pending offer or reject offers
   individually. Accepting one offer rejects all other pending offers and
   closes the need to new offers.

## Accepted-offer lifecycle

1. Accepting an offer moves the need to `in_progress` and creates one pending
   payment record for the agreed offer.
2. The requester pays the provider outside BuySellHub. No payment processor is
   integrated. The provider confirms receipt in the platform, changing the
   payment record from `pending` to `completed`.
3. After payment is confirmed, the requester can mark the need `done`.
4. Once the need is complete, the requester can submit one 1–5-star review for
   the provider.
5. Messaging is available only to the requester and selected provider, and
   only within the accepted offer's conversation thread.

## Statuses

- Need: `open` → `in_progress` → `done`
- Offer: `pending` → `accepted` or `rejected`
- Payment record: `pending` → `completed`

The requester owns the need and controls offer selection and completion. The
provider controls confirmation that outside-platform payment was received.
Reviews are requester-to-provider and can only be submitted after completion.

## Implementation notes

- Existing database fields named `seller_id`, `buyer_id`, and `proposal_id`
  are retained for compatibility; in the workflow they refer to the offer's
  provider, the need's requester, and the offer itself.
- The interface uses role-neutral terms such as “need,” “offer,” “requester,”
  and “provider.” Old buyer/seller-specific page URLs redirect to the neutral
  routes where possible.
