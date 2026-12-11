# Specification: Remove Proven-Unused Repository Assets

## Problem

The repository contains unused scaffold assets and an empty prompts directory.
Remove only items proven unused without disrupting the marketplace, database,
deployment, configuration, or documentation.

## Scope

- Delete these unreferenced tracked starter SVG assets:
  - `public/file.svg`
  - `public/globe.svg`
  - `public/next.svg`
  - `public/vercel.svg`
  - `public/window.svg`
- Remove the `public` directory after deleting those files if it is empty.
- Remove `.github/prompts` only if it remains empty when implementation begins.
  Keep the `.github` parent directory.
- Remove these empty directories left by the former Ollama feature:
  - `src/app/api/ollama-apply`
  - `src/app/api/ollama-implement`
  - `src/app/api/ollama-plan`
  - `src/app/api/ollama-sql`

## Evidence

- A repository-wide search found no references to any of the five SVG paths.
- `public/` contains only those five SVG files.
- `.github/prompts` is currently empty.
- A repository-wide directory scan (excluding generated `.next`, dependencies,
  and Git metadata) found four Ollama-named directories under `src/app/api`;
  each contains no files.
- `src/app/api/init-tables/route.ts` is not unused: the home page calls it, and
  middleware explicitly excludes it from authentication. Keep the route.
- Legacy buyer/seller, discovery, and request routes redirect to current pages;
  keep them to preserve URL compatibility.

## Explicitly out of scope

- Removing any application route, API, model, migration, database code,
  configuration, deployment file, or documentation.
- Deleting generated or ignored local data such as `.next`, `node_modules`,
  `.env`, or `tsconfig.tsbuildinfo`.
- Deleting any item that has a code, runtime, route, or documented use.

## Acceptance criteria

1. The five listed SVG assets are removed and no references to them remain.
2. The empty `public`, `.github/prompts`, and four listed Ollama directories
   are removed only if they remain empty; `.github` itself remains.
3. The database initialization route and all active app, compatibility,
   configuration, deployment, and documentation files remain unchanged.
4. The application still builds and type-checks.

## Verification

- Confirm the listed assets and empty directory are absent.
- Search the repository again for the removed asset paths.
- Run the production build and TypeScript check.

## Status and verification

Approved by the user before deletion; cleanup is complete.

- Deleted the five unreferenced starter SVGs.
- Removed the empty `public`, `.github/prompts`, and four listed Ollama API
  directories. Git does not track empty directories.
- Confirmed all approved paths are absent and the active `init-tables` route
  remains.
- A final source/documentation search found no references to the removed SVGs
  or Ollama API paths.
- `npx tsc --noEmit` passed; `git diff --check` passed.
- `npm run build` compiled and generated all static pages. It reported the
  repository's existing ESLint configuration error:
  `Unexpected non-object config at user-defined index 12`.
