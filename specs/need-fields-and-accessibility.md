# Need details and readable interface

**Status: Implemented.** The additive migration is registered with
`npm run db:migrate:marketplace` but has not been applied to a database. Apply
it only after confirming the configured target environment. The current app
has no working request-photo upload service, so this version accepts an
optional external photo/reference URL. The user was unavailable to confirm
the following defaults: URL instead of uploads, expiration at the end of the
selected date, separate city and delivery fields, and a consistent light theme.

## Problem and intended outcome

The need form currently collects a title, category, description, budget, and a
single free-text location. Providers need more structured information to
understand what is needed and whether they can fulfill it. Some operating
system dark-mode settings also produce a dark page background while the app's
text color tokens remain dark, making some text difficult to read.

Extend need details while keeping the marketplace's role-neutral workflow.
Make the added details visible to providers before they submit an offer. Keep
the app's existing light visual design consistent across system color-scheme
settings and make text, form labels, placeholders, and status messages
readable.

## Need fields

| Field | Required | Data and behavior |
| --- | --- | --- |
| Title | Yes | Descriptive title; minimum 3 characters |
| Category | Yes | Free-text category; providers use it to identify relevant needs |
| Description | Yes | Requirements and what matters most; minimum 10 characters |
| Photo or reference link | No | One external `http` or `https` URL, such as a hosted photo, product page, or example. Do not fetch or proxy the URL. No file uploads in this version. |
| Budget range | No | Minimum and maximum, non-negative whole PLN amounts; maximum cannot be below minimum |
| Quantity | No | Positive whole number |
| Condition | No | One of `new`, `used`, `refurbished`, or `not_applicable` |
| City or region | No | General location only; do not request a street address |
| Fulfillment method | No | One of `pickup`, `shipping`, `remote`, or `flexible` |
| Needed by | No | A date in the future or today, interpreted in `Europe/Warsaw` |

The condition and fulfillment choices are optional. `not_applicable` is
available for services or other needs where an item's condition does not make
sense. An empty value means the requester did not specify a preference.

The existing free-text category remains; this change does not add a taxonomy or
seller-routing engine. The budget remains whole PLN to match the existing
integer database columns. It must be labelled in PLN, not dollars.

## Needed-by expiration

- The optional date communicates the target date and controls expiration for
  needs that have not yet been selected.
- A request with `status='open'` expires at the end of its `needed_by` date in
  `Europe/Warsaw`. Beginning with the next Warsaw calendar date, it is no
  longer listed publicly and cannot receive offers or start checkout.
- A scheduled, authenticated server task marks overdue open requests
  `expired`. API eligibility checks enforce the same cutoff even if the
  scheduled task has not run yet.
- Expiration never changes an `in_progress`, `done`, or `cancelled` need and
  does not alter a funded transaction or its agreed delivery deadline.
- Existing requests with no `needed_by` date remain open under their current
  status rules.

## Data, APIs, and compatibility

- Add nullable `reference_url`, `quantity`, `condition`, `delivery_method`, and
  `needed_by` columns to the existing lowercase `requests` table. Reuse
  `location` for city or region. Keep old rows valid.
- Apply the additive migration through
  `npm run db:migrate:marketplace`; do not use generic Sequelize migrations
  against the lowercase application schema.
- Validate all fields on both client and server. Restrict reference URLs to
  `http` or `https`, reject embedded URL credentials, and constrain choice
  fields to the values above.
- Enforce expiration in public need browsing, offer submission, checkout
  creation, and successful capture. An expired request must not be made
  eligible merely by manipulating client state.
- Display category, budget in PLN, quantity, condition, location, fulfillment
  method, needed-by date, and a safe external reference link on relevant
  provider-facing need views.
- Keep authorization, payment, consent, offer-selection, and funded-work
  behavior as defined in
  [marketplace-payments-and-disputes.md](./marketplace-payments-and-disputes.md).

## Readability and color

- Keep a consistent light theme regardless of the operating system's
  `prefers-color-scheme`; do not combine a dark background with the current
  dark text tokens.
- Ensure normal text, labels, placeholders, links, validation messages, and
  controls meet WCAG AA contrast: at least 4.5:1 for normal text and 3:1 for
  large text and visual focus indicators.
- Keep focus indicators visible. Do not blur text or lower text opacity to
  communicate secondary status.
- Preserve the current layout and palette direction; change only colors needed
  to meet readability and contrast requirements.

## Client state

- Keep need creation as a single-page form managed by React Hook Form and the
  shared Zod schema. Redux is not required for this form: these inputs are not
  shared workflow state and do not need to survive navigation or reload.
- Redux remains limited to the separate payment workflow described in
  [REDUX_PAYMENT_WORKFLOW.md](../REDUX_PAYMENT_WORKFLOW.md).

## Acceptance criteria

1. The form marks title, category, and description required; the other listed
   fields remain optional and validate on both client and server.
2. A requester can provide quantity, condition, a general location,
   fulfillment method, an optional safe reference URL, and an optional
   `needed by` date.
3. Providers can read the supplied details on browse, detail, and offer
   preparation views.
4. An open request is publicly hidden and cannot accept an offer or checkout
   after its date expires. It is not marked expired before the end of its date
   in `Europe/Warsaw`, and funded work is unaffected.
5. Existing requests and offers remain compatible with nullable new fields.
6. Light-theme text, labels, placeholders, validation feedback, and focus states
   meet the specified contrast thresholds regardless of the operating system's
   dark-mode preference.
7. Type checking, focused validation tests, and the production build pass.
