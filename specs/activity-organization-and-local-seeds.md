# Activity organization and local sample needs

## Status

Implemented. No database migration or seed command was run because the target
database and requester account were not confirmed. The request-fields migration
is additive and remains separate from any database cleanup. Do not delete
application data to address a missing-column error.

## Problem

The public needs API now queries `requests.needed_by`. If the request-fields
migration has not been applied, the page hides the database error behind
“Could not load open needs.” The activity page also renders every posted need
and offer in one list, making completed and expired items compete with current
work.

## Database safety and sample needs

- Preserve all existing accounts, needs, offers, deals, payment attempts, and
  audit history. Schema changes use the additive marketplace migration.
- When a required request-fields column is missing, return an actionable API
  error identifying the migration command; do not silently omit fields or
  clear tables.
- Provide a separate opt-in development seed command that inserts at least
  five varied example needs for an explicitly selected existing `user_id`.
- The seed command must be idempotent, must never delete rows, and must refuse
  production or a remote database unless a separate explicit non-production
  confirmation is provided.
- Run `npm run db:seed:needs -- --user-id <existing-user-id>` after the
  migration. Add `--confirm-non-production` only after independently
  confirming a remote database is non-production.
- Never create a demo account or embed a password. Do not execute the seed
  command against an unconfirmed database.
- Sample needs use valid field values, PLN budgets, and open status; they do
  not create offers, transactions, payment records, or messages.

## Activity organization

- Keep funded active deals prominent, grouped separately from need and offer
  history.
- Move paid-out and refunded deals into a collapsed deal-history group.
- Show open needs and pending offers first, with newest items first.
- Keep completed, cancelled, and expired needs and terminal offers in
  collapsed, labelled history sections, also newest first.
- Treat accepted offers on an in-progress need as active; treat offers on
  completed, cancelled, or expired needs as history.
- Show counts in section labels and retain links to the associated need or
  deal. Do not change payment or offer lifecycle rules.
- Keep this view local to the activity page; Redux is not needed.

## Acceptance criteria

1. Missing request-fields schema produces an actionable migration message
   instead of a generic browse failure.
2. The database migration preserves existing rows; no reset command drops
   tables or data.
3. An explicit local seed command can create at least five needs for a chosen
   existing requester and can be run repeatedly without duplicating them.
4. Activity surfaces active work before closed/history items and keeps closed
   items accessible in collapsible groups.
5. Type checking, focused seed/organization tests, and production build pass.
