# Spec-Driven Development

These instructions are mandatory for every feature implementation and bug fix
in this repository.

## Before implementation

1. Read this file before inspecting or editing implementation code.
2. Inspect the worktree and relevant product documentation. Preserve unrelated
   user changes.
3. Identify the approved specification for the requested change. A conversation,
   tagged file, business-logic overview, or high-level implementation plan is
   not by itself a complete specification.
4. If there is no complete specification, do not edit application code. Work
   with the user to define one and get explicit approval first. Ask focused
   questions when scope, behavior, edge cases, permissions, or acceptance
   criteria are unclear. Do not fill product gaps with assumptions.
5. After the specification is approved, prepare an implementation plan that
   maps the requirements to components, data/API changes, compatibility,
   migrations, and validation. Get approval for the plan before implementation
   when the workflow requires plan approval.

## What a specification must define

Include the relevant items below; mark non-applicable items as out of scope
rather than leaving them ambiguous:

- Problem and intended user outcome
- Actors, terminology, and permissions
- In-scope and explicitly out-of-scope behavior
- User-visible flows and state transitions
- Business rules, defaults, limits, and decision authority
- Validation, error handling, and important edge cases
- Data/API effects, compatibility requirements, and migration behavior
- Acceptance criteria that can be verified
- Expected tests and any environment or deployment constraints

Keep the approved specification as the source of truth. Prefer a focused file
under `specs/` for ongoing or multi-step work. A plan describes how to implement
the specification; it must not silently add product requirements.

## While implementing

- Implement only approved requirements. If code inspection reveals a missing
  decision or a necessary scope change, stop and ask for a specification
  amendment before proceeding.
- Keep changes surgical, follow existing patterns, and update directly related
  documentation.
- Preserve existing data and unrelated worktree changes. Use additive,
  reversible migrations when possible; explain any unavoidable data or
  compatibility impact before making it.
- Enforce authorization and business rules at the server/API boundary; client
  UI checks are not a substitute.
- Do not add dependencies or test infrastructure unless the approved
  specification requires them.

## Verification and completion

- Map acceptance criteria to focused tests or explicit verification steps.
- Run the smallest relevant checks, then a broader build/type check when
  appropriate.
- Do not run destructive or production-data tests without explicit approval.
- Report checks that passed, failed, or could not be run. Never describe a
  build, test, migration, or integration flow as verified unless it was
  actually run.
- Before finishing, summarize the implemented requirements, changed areas,
  validation results, remaining limitations, and any required deployment or
  migration steps.
