# Offer Submission Migration Readiness

**Status:** Operational remediation derived from the approved marketplace
payment specification. This does not authorize applying migrations to a
remote database.

## Problem

Offer submission now records payment terms and delivery days in the `proposals`
table. If the approved marketplace payment migration has not been applied, the
API catches the missing-column database error and returns a generic 500
response.

## Intended outcome

Make a missing payment schema an actionable service-unavailable response.
Document the verified migration state and prevent operators from blindly
running the current Sequelize migration history against this database.
Do not silently run DDL from an application request or apply a migration to
any database as part of this change.

## Scope and constraints

- Confirm which payment columns are required for offer submission.
- Keep migration execution explicit and operator-controlled.
- Provide a dedicated command that runs only the idempotent lifecycle and
  payment migrations against the existing lowercase application schema.
- Provide a read-only preflight mode and reject databases missing the required
  existing application tables.
- Detect missing database tables or columns in offer submission and return HTTP
  503 with instructions to apply migrations.
- Preserve generic 500 handling for unrelated database errors.
- Document that existing legacy migrations are unrecorded in this database
  and that the CLI reports them as pending; do not recommend running them
  blindly because they create a parallel uppercase schema.
- Do not alter the approved payment lifecycle, migration contents, or existing
  application data.
- Do not execute migrations against the configured database during this task.

## Acceptance criteria

1. The offer API returns an actionable 503 response for PostgreSQL missing
   table/column errors, while unrelated errors remain 500 responses.
2. Focused tests cover missing-schema and unrelated-error classification.
3. The dedicated command skips historical table-creation migrations; its
   `--check` option makes no database changes.
4. Documentation tells operators to verify the target database before running
   the dedicated migration command.
5. No schema mutation occurs during startup or offer submission.
