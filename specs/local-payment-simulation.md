# Local Payment Simulation With Redux

**Status: Behavioral requirements approved by user; source of truth for the
development-only payment simulation.** The marketplace payment and dispute
rules remain defined by
[marketplace-payments-and-disputes.md](./marketplace-payments-and-disputes.md).

## Problem and intended outcome

The current payment flow requires Adyen configuration and an active provider
payment account, so local users cannot exercise the marketplace payment
lifecycle without external PSP onboarding or credentials. Add an explicitly
local simulation path so requester, provider, and administrator workflows can
be exercised against a development database without contacting Adyen or
another PSP.

The approved marketplace payment and dispute rules remain authoritative. The
simulator changes only how payment-provider events and settlement confirmations
are produced during local development.

## Actors and permissions

- Requesters, providers, and administrators retain the roles and server-side
  permissions already defined by
  `marketplace-payments-and-disputes.md`.
- The existing route-level participant and administrator checks apply to
  simulated transitions. Redux state and client controls do not grant
  permissions.
- Simulator endpoints and controls are available only when
  `NODE_ENV=development` and `PAYMENTS_MODE=simulation`. They must reject
  requests in every other environment or mode.
- Developers must configure the application to use a non-production database
  before exercising simulation flows. Simulator actions must not be used
  against production data.

## In scope

1. Add a local simulation mode that makes no Adyen, Stripe, or other PSP
   network requests and requires no PSP credentials or provider account
   mapping.
2. Keep the existing payment lifecycle and its business rules. Simulated
   payment and settlement events must pass through server-side validation and
   persist their state changes, references, and audit events in the configured
   development database.
3. Use Redux Toolkit and React Redux for client-side payment workflow state.
   The database remains the source of truth: reloads obtain state from existing
   protected APIs; payment state is not persisted in browser localStorage.
4. Provide local checkout controls to simulate payment success, failure, or
   cancellation.
5. On simulated success, apply the same eligibility, reservation, one-funded-
   offer-per-need, offer acceptance, competing-offer rejection, request
   closure, transaction creation, and messaging-unlock rules as a valid PSP
   capture.
6. On simulated failure or cancellation, release the reservation, keep the
   need open and offers pending, and keep messaging locked.
7. Let the existing provider, requester, and administrator flows exercise work
   start, delivery, requester acceptance, dispute opening/response, and admin
   full-refund or full-payout decisions. In simulation mode, eligible refund
   and payout operations are confirmed internally and recorded as completed;
   they must not call an external PSP.
8. The existing deadline/cron rules remain time-based. This feature does not
   add clock manipulation or shorten real review and dispute deadlines.

## Out of scope

- Real charges, transfers, refunds, payouts, PSP webhooks, PSP onboarding, or
  any network integration.
- Enabling simulation or payment operations in production.
- Changes to the approved commission, consent, reservation, work, review,
  dispute, refund, payout, or legacy-transaction rules.
- LocalStorage persistence of simulated payment or authentication state.
- Accelerated clocks or bypasses for existing deadline rules.

## State and data requirements

- Mark simulated payment records distinctly (for example,
  `psp_provider='simulation'`) and use clearly identified synthetic provider
  references. They must never be treated as Adyen-confirmed payments.
- Preserve the existing audit trail and idempotency guarantees for simulated
  capture, refund, and payout transitions.
- Do not require a provider account mapping for a simulation checkout. Continue
  to require valid offer terms, requester ownership, an open request, and all
  existing checkout reservation and amount checks.
- Additive schema changes are out of scope unless implementation inspection
  proves existing columns cannot represent simulation records safely. Any
  needed schema change requires a specification amendment before
  implementation.
- Redux holds client workflow/display state only. It must not be the authority
  for transaction amounts, roles, eligibility, or lifecycle status.

## Deal discoverability and guidance

- Keep funded needs out of the public browse feed so they cannot receive new
  offers, but make each active deal easy for both participants to find after
  funding.
- Provide an authenticated, role-neutral “My deals” entry point. List active
  participant deals with the need title, the user's role in that deal, current
  lifecycle status, the next expected action, and a direct link to the existing
  participant-authorized deal view. Link to it from the browse-needs screen as
  well as the main navigation.
- The same account may be the requester in one deal and the provider in
  another. Determine role and next action independently for each deal from
  server-returned participant IDs and state.
- Make active deals distinguishable from completed or refunded history. Do not
  make a closed need appear open or allow a participant to bypass existing
  route-level authorization.
- Explain the next step for the relevant participant: the provider starts or
  delivers funded work; the requester reviews delivered work; either
  participant sees when settlement or dispute handling is pending.
- Keep the existing payment, work, delivery, dispute, and settlement rules.
  This UX improvement does not introduce new financial states, database
  requirements, or deadline shortcuts.

## Error handling and safety

- Return an explicit unavailable response when simulation mode is not enabled
  or the environment is not development.
- Do not fall back silently between simulation and Adyen. The selected mode
  must determine one provider path; simulation mode must fail closed rather
  than call a real PSP.
- Reject duplicate, expired, unauthorized, or otherwise ineligible simulated
  transitions using the same lifecycle constraints as real provider events.
- Make checkout creation safe under duplicate submissions: an already active
  checkout must be returned when it belongs to this simulation, and a competing
  reservation must produce an actionable conflict instead of an internal
  server error.
- Persist a simulated checkout's pending state and its audit event atomically.
  If the request response is interrupted after the checkout was committed, the
  page must restore the existing pending checkout from the server instead of
  asking the requester to reload or create another attempt.
- Explicitly cast values passed to PostgreSQL polymorphic JSON builders so
  prepared checkout queries have unambiguous parameter types.
- On the deal page and active-deal card, state who acts next, the exact control
  they should use, and what the other participant should wait for. Include
  “no action needed” when the current step belongs to the other participant or
  is being processed by the system.
- When a checkout fails because required database tables or columns are
  missing, return a migration-specific unavailable response. Keep unexpected
  failures generic to clients and log their underlying details server-side.
- Preserve existing payment failures and audit them; do not report simulated
  settlement as complete unless the corresponding database transition
  succeeds.

## Acceptance criteria

1. Checkout can be exercised locally without Adyen configuration or provider
   account mapping, while all existing requester, offer, consent, price, and
   reservation checks remain enforced.
2. Success, failure, and cancellation are explicit user-selected simulator
   outcomes. Success follows the existing funded-offer transition; failure and
   cancellation leave the request and offers open and messaging locked.
3. Provider work, requester acceptance, dispute, administrator decision,
   refund, and payout paths use the existing server-side rules. Simulated
   refunds and payouts are durably recorded as completed without external
   network calls.
4. Simulation API requests are rejected unless both the development environment
   and simulation mode are active, regardless of client-side controls.
5. Existing Adyen behavior remains available only through its existing explicit
   configuration path and is not invoked by simulation mode.
6. Redux reflects server results; refreshing the page reloads authoritative
   state from protected APIs, with no payment-state localStorage persistence.
7. Tests verify environment/mode rejection, outcome transitions, authorization,
   idempotency, and that simulation does not invoke PSP requests. Type checking
   and the relevant build/lint checks pass.
8. Documentation explains local simulation setup, the non-production database
   requirement, and the fact that simulated records do not represent real
   payments.
9. After funding closes a need to new offers, both participants can find the
   active deal from the authenticated “My deals” entry point without using the
   public browse feed.
10. The main navigation and browse-needs screen provide access to “My deals.”
    Deal cards identify the participant's role, current status, and next
    expected action, and link to the existing authorized deal view.
11. Simultaneous or repeated checkout submissions do not leak a database
   uniqueness error; a matching active simulated checkout is reused, while a
   competing or in-progress reservation receives a clear conflict response.
12. Missing checkout schema returns an actionable migration message; other
   unexpected checkout failures remain logged without exposing database
   details to clients.
13. If a simulated checkout was committed but its POST response was lost,
   the page restores the existing attempt automatically and presents its
   outcome controls without requiring a manual reload.
14. After funding, both participants can identify who must act next and where:
   the provider starts and delivers work, the requester reviews delivered work,
   and dispute/system-processing states describe the responsible party or that
   no participant action is currently required.
15. Checkout creation and its audit insert succeed with PostgreSQL's prepared
   parameter binding; JSON builder inputs have explicit SQL types.

## Implementation constraints

- Keep `marketplace-payments-and-disputes.md` as the source of truth for
  business rules; this feature is a development-only provider simulation
  supplement.
- Redux Toolkit and React Redux are required by the requested client state
  approach. Add them as implementation dependencies.
- Preserve existing Adyen code paths and unrelated worktree changes.
