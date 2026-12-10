import { NextResponse } from 'next/server';
import {
    createUsersTable,
    createRequestsTable,
    createProposalsTable,
    createFilesTable,
    createReviewsTable,
    createMessagesTable,
    createTransactionsTable,
    ensureMarketplaceLifecycleSchema,
} from '../../lib/data';

export async function GET() {
  await createUsersTable();
  await createRequestsTable();
  await createProposalsTable();
  await createFilesTable();
  await createReviewsTable();
  await createMessagesTable();
  await createTransactionsTable();
  await ensureMarketplaceLifecycleSchema();
  return NextResponse.json({ status: 'Tables created or already exists.' });
}
