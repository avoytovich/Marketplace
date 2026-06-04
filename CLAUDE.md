# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev          # Start dev server with Turbopack (http://localhost:3000)
npm run build        # Production build
npm run lint         # ESLint check
npm run db:migrate   # Run Sequelize migrations against the configured DB
```

No test framework is installed — there are no test scripts or test files.

## Architecture

Full-stack Next.js 15 app using the **App Router**. There is no separate backend server; API routes live under `src/app/api/` and run as serverless functions on Vercel.

**Database**: Neon serverless PostgreSQL. The ORM is Sequelize with sequelize-typescript. Models live in `models/`, migrations in `migrations/`, and DB config in `config/config.json`. The `.env` file holds the Neon connection string (`DATABASE_URL` pooler URL).

**Auth**: JWT-based sessions stored as `HttpOnly` cookies. `src/utils/auth.ts` handles token signing/verification (jose + jsonwebtoken) and bcrypt password hashing. `src/middleware.ts` protects routes by validating the JWT cookie. `src/contexts/AuthContext.tsx` provides auth state client-side.

**Roles**: Users can be `buyer`, `seller`, `user`, or `admin`. Route segments under `src/app/buyer/` and `src/app/seller/` serve role-specific views.

**Data model** (7 tables): Users → Requests (buyer postings) → Proposals (seller offers) → Messages (per-proposal thread) → Transactions → Reviews → Files (request attachments).

## AI feature

### AI SQL Search (Existing)

`src/lib/ollama.js` calls a locally running Ollama instance (model `llama3.1:8b` by default) to translate natural language into SQL. The `/api/ollama-sql` route exposes this. The home page (`src/app/page.tsx`) has an AI search bar wired to this endpoint.

### AI Implementation Planner (New)

A `/plan` command system allows authenticated users to request Ollama generate detailed implementation plans with code diffs.

**Usage Flow**:

1. Navigate to `/plan` (requires JWT authentication)
2. Enter a natural language request (e.g., "Add a user dashboard")
3. Ollama analyzes repository context and generates a structured plan
4. User reviews and approves the plan
5. Upon approval, Ollama generates implementation code with diffs
6. User reviews diffs and can copy them for manual application

**Files**:

- `/src/app/plan/page.tsx` — Protected page for plan UI
- `/src/app/api/ollama-plan/route.ts` — Endpoint to generate plans
- `/src/app/api/ollama-implement/route.ts` — Endpoint to generate implementation
- `/src/components/PlanChat.tsx` — Main UI component managing plan workflow
- `/src/components/DiffViewer.tsx` — Component to display and highlight code diffs
- `/src/utils/repository-context.ts` — Reads repo structure and injects context into prompts
- `/src/utils/prompts.ts` — System and user prompts for Ollama
- `/src/utils/diff-parser.ts` — Parses implementation output to extract diffs
- `/src/lib/ollama.js` — Extended with `generatePlan()` and `generateImplementation()` functions

**API Endpoints** (require JWT auth):

- `POST /api/ollama-plan` — Generate plan from user request
  - Request: `{ request: string }`
  - Response: `{ success: true, plan: string, request: string }`
- `POST /api/ollama-implement` — Generate implementation from approved plan
  - Request: `{ plan: string }`
  - Response: `{ success: true, implementation: string, files: DiffFile[] }`

**Context Injection**:

- Plans are generated with full repository context (file tree, CLAUDE.md, config files)
- Helps Ollama understand architecture, tech stack, and existing patterns
- Prevents hallucination of non-existent patterns

**Ollama Setup** (required for AI search to work):

1. Install Ollama from [ollama.ai](https://ollama.ai)
2. Download the model: `ollama pull llama3.1:8b`
3. Run the Ollama server: `ollama serve` (listens on `http://localhost:11434`)
4. The app will automatically detect when Ollama is available and show the AI search feature
5. If Ollama is unavailable, users will see a warning but the app continues to function

Optional: Set `OLLAMA_BASE_URL` and `OLLAMA_CHAT_MODEL` in `.env` to use a different Ollama endpoint or model. Defaults are `http://localhost:11434` and `llama3.1:8b`.

## Key Conventions

- Path alias `@/*` maps to `./src/*` (configured in `tsconfig.json`).
- Formatting: Prettier with single quotes, 2-space indent, 80-char line width (`.prettierrc`).
- Tailwind CSS 4 via PostCSS — no `tailwind.config.*` file; configuration is in `postcss.config.mjs`.
- `src/components/ClientLayout.tsx` wraps the app shell and reads auth context to show/hide navigation. Add new global client-side providers here.

## Environment

Required `.env` variables:

- `DATABASE_URL` — Neon Postgres pooler connection string (`DATABASE_DATABASE_URL` in current `.env`)
- `JWT_SECRET` — secret for signing JWTs (falls back to a hardcoded default if missing — always set explicitly)
- Optional: `OLLAMA_BASE_URL`, `OLLAMA_CHAT_MODEL`, `OLLAMA_EMBED_MODEL` — Ollama configuration (see setup instructions above)
