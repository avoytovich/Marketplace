# Redux in BuySellHub: business and technical guide

## What Redux does here

Redux Toolkit holds a small, temporary client-side view of the payment workflow
so the interface can show checkout progress and the currently loaded deal.
It does not process payments, decide who is allowed to act, or store the
marketplace's authoritative payment record.

The business flow remains:

1. A requester chooses a provider's offer and starts checkout.
2. The server validates the offer, requester, terms, amount, and reservation.
3. The server records payment and deal state in PostgreSQL. In development
   simulation mode, it records a synthetic outcome without moving money.
4. The interface reloads the deal from protected APIs and displays the current
   state and actions available to that participant.

In short:

```text
User action
  -> React component dispatches a Redux action
  -> component calls a protected API
  -> server validates and updates the database
  -> component reloads server data and dispatches it to Redux
  -> React renders the refreshed state
```

## How the Redux store is set up

- [`src/lib/store.ts`](./src/lib/store.ts) creates the Redux Toolkit store with
  one reducer, `paymentWorkflow`. It also exports the `RootState`, `AppStore`,
  and `AppDispatch` TypeScript types.
- [`src/components/StoreProvider.tsx`](./src/components/StoreProvider.tsx)
  creates one store for the mounted client application and exposes it through
  React Redux's `<Provider>`.
- [`src/components/ClientLayout.tsx`](./src/components/ClientLayout.tsx)
  places that provider around the application, so pages can use
  `useDispatch` and `useSelector`.
- [`src/lib/payments/payment-slice.ts`](./src/lib/payments/payment-slice.ts)
  defines the payment workflow state and the synchronous reducers that change
  it.

The store is created with `configureStore`; Redux Toolkit supplies the reducer
and dispatch infrastructure. The application does not currently use Redux
async thunks for network requests. The offer/progress page calls `fetch`
directly, then dispatches Redux actions as the request starts or server data
arrives.

## What is in Redux state

The store currently has this top-level shape:

```text
RootState
└── paymentWorkflow
    ├── checkoutStatus
    ├── checkout
    ├── transaction
    └── error
```

| Redux field      | Technical purpose                                                         | Business meaning                                                                                                          |
| ---------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `checkoutStatus` | UI phase: `idle`, `starting`, `awaiting_outcome`, or `submitting_outcome` | Tells the requester whether checkout is not active, being prepared, ready for a local outcome, or currently resolving one |
| `checkout`       | Checkout attempt ID, offer ID, expiry, and PLN price breakdown            | Temporary display data for the reserved offer: offer price, 10% commission, requester total, and provider payout          |
| `transaction`    | A typed snapshot of the loaded transaction and dispute fields             | The last server-loaded deal status, participant IDs, amounts, deadlines, and dispute details used to render the deal page |
| `error`          | Most recent Redux-managed checkout/workflow error                         | Error text for checkout or simulated-outcome failures that the UI should show                                             |

`checkout` and `transaction` are different concepts. A checkout is a temporary
reservation before funding. In the new payment lifecycle, the server creates a
transaction after successful funding. The transaction field can also contain
an existing legacy record. A pending checkout is not proof of payment, and a
Redux transaction snapshot is not the database record itself.

## Reducers mapped to the business journey

All current reducers are synchronous. They update presentation state; they do
not make HTTP requests or write to the database.

| Action                             | State transition                                                                                                                    | When it is used                                                                                           |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `checkoutStarted()`                | Sets status to `starting`; clears the previous checkout and error                                                                   | The requester submits the checkout form                                                                   |
| `checkoutRestored(attempt)`        | Stores a server-returned pending attempt; status becomes `awaiting_outcome`. A `null` attempt clears checkout and returns to `idle` | The page restores an existing local checkout after loading, or receives a new simulation reservation      |
| `checkoutOutcomeStarted()`         | Sets status to `submitting_outcome`; clears the error                                                                               | The requester chooses simulated success, failure, or cancellation                                         |
| `checkoutCleared()`                | Clears checkout, status, and Redux error; leaves `transaction` unchanged                                                            | The checkout is complete, no active checkout exists, or the UI is handing off to an external checkout URL |
| `paymentTransactionLoaded(record)` | Replaces the transaction snapshot; accepts `null` when no accepted deal is loaded                                                   | The page loads or refreshes the deal from the API                                                         |
| `paymentWorkflowFailed(message)`   | Stores the error. If a checkout remains, it returns to `awaiting_outcome`; otherwise it returns to `idle`                           | A checkout request or simulated outcome request fails                                                     |

The component also keeps some state locally with React `useState`, including
form text, selected terms checkboxes, loading/working indicators, success
messages, messages, reviews, and evidence. Redux is intentionally limited to
the payment workflow snapshot rather than becoming a store for every page
field.

## End-to-end example: requester simulates payment

The main UI implementation is
[`src/app/needs/[requestId]/offers/page.tsx`](./src/app/needs/[requestId]/offers/page.tsx).

1. **Load the page.** The component fetches the need and offers. If an accepted
   offer exists, it fetches the participant-authorized transaction and
   dispatches `paymentTransactionLoaded`. If no offer has been accepted and the
   signed-in user owns the need, development simulation mode may also fetch a
   pending checkout and dispatch `checkoutRestored`.
2. **Start checkout.** After the requester accepts the displayed terms, the
   component dispatches `checkoutStarted()` and sends
   `POST /api/payments/checkout`. The server validates eligibility and creates
   the reservation. For simulation, the response contains the attempt and
   amounts; the component dispatches `checkoutRestored(attempt)`. For a real
   configured provider, the component clears checkout UI state and navigates to
   the provider's hosted checkout URL.
3. **Choose a simulation outcome.** The requester selects success, failure, or
   cancellation. The UI dispatches `checkoutOutcomeStarted()` and posts the
   selected outcome to `POST /api/payments/simulation`. The route and payment
   service enforce development mode, requester ownership, reservation status,
   and lifecycle rules. Redux does not approve the outcome.
4. **Refresh from the server.** On a successful response, the component clears
   checkout UI state, shows a result, and reloads the page data. The server
   response and database determine whether the offer became accepted and a
   funded transaction now exists. The component then dispatches
   `paymentTransactionLoaded` with the refreshed transaction.
5. **Continue work and delivery.** Start-work, deliver-work, requester
   acceptance, and dispute actions call the transaction API directly. After a
   successful action, the page reloads the transaction and dispatches its new
   server state. It does not optimistically mark work delivered or payout
   complete in Redux.

The database-side simulation logic is in
[`src/lib/payments/simulation.ts`](./src/lib/payments/simulation.ts), while
checkout capture transitions are shared through
[`src/lib/payments/capture.ts`](./src/lib/payments/capture.ts).

## Source of truth, authorization, and persistence

- **PostgreSQL is authoritative.** It holds checkout reservations, payment and
  work statuses, participants, amounts, deadlines, disputes, and audit events.
  Redux holds only the latest data needed to render the current client view.
- **The server enforces permissions.** API routes identify the signed-in user
  and check requester/provider ownership and allowed lifecycle transitions.
  Hiding a button in React or changing Redux state in browser tools does not
  grant permission.
- **The server calculates and records money state.** Redux does not decide the
  price, commission, payout, refund, or whether payment succeeded. Simulated
  records are explicitly marked as simulation data by server-side logic.
- **The browser's mode flag is presentation-only.** The client may show
  simulation controls when `NEXT_PUBLIC_PAYMENTS_MODE=simulation`, but the
  server independently requires development mode and
  `PAYMENTS_MODE=simulation` before it accepts a simulated action.
- **Redux is not persisted.** There is no Redux local-storage persistence.
  Reloading the page recreates the in-memory store, then the page obtains
  authoritative state through protected APIs and repopulates the relevant
  fields.
- **Real-provider events are separate from Redux.** In Adyen mode, a verified
  provider callback updates the database. The UI must fetch the resulting
  state; browser redirects alone do not confirm payment.

The current implementation is deliberately small: one payment slice, direct
API calls in the offer/progress page, and server-backed refreshes. Redux is a
client workflow/display layer, not a payment engine, ledger, or replacement for
the marketplace's authorization and business rules. For the complete business
rules, see [`BUSINESS_LOGIC.md`](./BUSINESS_LOGIC.md) and the approved
simulation requirements in
[`specs/local-payment-simulation.md`](./specs/local-payment-simulation.md).
