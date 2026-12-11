import 'dotenv/config';
import { neon } from '@neondatabase/serverless';
import { sampleNeeds } from '../src/lib/requests/sample-needs.ts';

function parseArguments(args) {
  const userIdIndex = args.indexOf('--user-id');
  if (userIdIndex < 0 || !args[userIdIndex + 1]) {
    throw new Error(
      'Usage: npm run db:seed:needs -- --user-id <existing-user-id> [--confirm-non-production]'
    );
  }

  const userId = Number(args[userIdIndex + 1]);
  if (!Number.isSafeInteger(userId) || userId < 1) {
    throw new Error('--user-id must be a positive integer.');
  }

  const supportedArguments = new Set([
    '--user-id',
    String(userId),
    '--confirm-non-production',
  ]);
  const unsupported = args.filter((argument) => !supportedArguments.has(argument));
  if (unsupported.length) {
    throw new Error(`Unsupported arguments: ${unsupported.join(', ')}`);
  }

  return {
    userId,
    confirmedNonProduction: args.includes('--confirm-non-production'),
  };
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed while NODE_ENV is production.');
  }

  const databaseUrl = process.env.DATABASE_DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_DATABASE_URL is required.');
  }

  const { userId, confirmedNonProduction } = parseArguments(
    process.argv.slice(2)
  );
  const databaseHost = new URL(databaseUrl).hostname.toLowerCase();
  const isLocalDatabase = [
    'localhost',
    '127.0.0.1',
    '::1',
    '[::1]',
  ].includes(databaseHost);
  if (!isLocalDatabase && !confirmedNonProduction) {
    throw new Error(
      'Refusing to seed a remote database without --confirm-non-production. Confirm that the target is a non-production database first.'
    );
  }

  const sql = neon(databaseUrl);
  const owner = await sql.query(
    'SELECT user_id FROM users WHERE user_id = $1 LIMIT 1',
    [userId]
  );
  if (!owner.length) {
    throw new Error(`No existing requester account has user_id ${userId}.`);
  }

  try {
    await sql.query(
      `SELECT reference_url, quantity, condition, delivery_method, needed_by
       FROM requests
       LIMIT 0`
    );
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === '42703'
    ) {
      throw new Error(
        'The request-fields migration is missing. Run npm run db:migrate:marketplace before seeding.'
      );
    }
    throw error;
  }

  let inserted = 0;
  for (const need of sampleNeeds) {
    const rows = await sql.query(
      `INSERT INTO requests
         (user_id, title, category, description, location, budget_min,
          budget_max, reference_url, quantity, condition, delivery_method,
          needed_by, status, created_at)
       SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'open', NOW()
       WHERE NOT EXISTS (
         SELECT 1
         FROM requests
         WHERE user_id = $1
           AND title = $2
           AND category = $3
       )
       RETURNING request_id`,
      [
        userId,
        need.title,
        need.category,
        need.description,
        need.location,
        need.budget_min,
        need.budget_max,
        need.reference_url,
        need.quantity,
        need.condition,
        need.delivery_method,
        need.needed_by,
      ]
    );
    if (rows.length) inserted += 1;
  }

  console.log(
    `Sample needs complete: ${inserted} inserted, ${sampleNeeds.length - inserted} already present. No rows were deleted.`
  );
}

main().catch((error) => {
  console.error(
    'Sample need seeding failed:',
    error instanceof Error ? error.message : 'Unexpected error.'
  );
  process.exitCode = 1;
});
