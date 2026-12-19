# Marketplace Business Logic

## Roles

Users do not have permanent buyer or seller roles. A user who posts a need is
the requester for that need. A user who submits an offer is the provider.

## Need and offer flow

1. An authenticated user posts a need.
2. Other authenticated users can submit offers to open needs.
3. The requester compares offers and may accept one pending offer or reject
   offers individually.
4. Accepting an offer closes the need to other offers and rejects competing
   pending offers.
5. Open needs with an elapsed needed-by date expire and cannot receive offers.

## Statuses

- Need: `open` -> `in_progress` -> `done`, or `expired`/`cancelled`
- Offer: `pending` -> `accepted` or `rejected`

The existing marketplace does not process, hold, refund, or payout payments.
Payment status is not part of need or offer authorization.
