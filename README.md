This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

## Marketplace payment database setup

The payment flow requires the additive marketplace payment migration before
offers can be submitted. Offer submission returns an actionable migration
error if the required schema is missing; the application does not run
migrations automatically.

The existing database was initialized by application SQL while the historical
Sequelize migrations remain unrecorded. Do not run `npm run db:migrate`
against it until the existing schema and migration history are reconciled:
the legacy migrations create uppercase tables alongside the application's
lowercase tables. For that existing lowercase schema, verify
`DATABASE_DATABASE_URL` points to the intended environment, run the read-only
preflight, then apply only the lifecycle and payment migrations:

```bash
npm run db:migrate:marketplace -- --check
npm run db:migrate:marketplace
```

The second command changes the database schema. Do not run it against
production without approval.

## Local payment simulation

To exercise the payment lifecycle without Adyen credentials or external
payment-provider calls, run the app with `PAYMENTS_MODE=simulation` and
`NEXT_PUBLIC_PAYMENTS_MODE=simulation` in development. Point
`DATABASE_DATABASE_URL` at a non-production development database first; the
simulator writes checkout, transaction, audit, refund, and payout state to that
database. Never enable this mode against production data.

The requester can choose a simulated checkout success, failure, or
cancellation. Later work, delivery, dispute, refund, and payout transitions use
the normal server-side rules. Redux holds only in-memory UI state; the database
remains authoritative. Payment deadlines are not accelerated. Simulated
records are marked with `psp_provider='simulation'` and do not represent real
charges or transfers. Simulator APIs reject requests outside development, and
simulation mode never falls back to Adyen.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
