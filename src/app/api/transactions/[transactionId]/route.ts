import { neon } from '@neondatabase/serverless';
import { NextRequest, NextResponse } from 'next/server';
import { getRouteUserId } from '@/utils/route-user';

type RouteContext = { params: Promise<{ transactionId: string }> };

export async function PATCH(request: NextRequest, context: RouteContext) {
  const providerId = getRouteUserId(request);
  if (!providerId) {
    return NextResponse.json({ message: 'Authentication required' }, { status: 401 });
  }

  const { transactionId: rawTransactionId } = await context.params;
  const transactionId = Number(rawTransactionId);
  if (!Number.isSafeInteger(transactionId) || transactionId < 1) {
    return NextResponse.json({ message: 'Invalid payment record id' }, { status: 400 });
  }

  try {
    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    const rows = await sql.query(
      `UPDATE transactions
       SET payment_status = 'completed'
       WHERE transaction_id = $1
         AND provider_id = $2
         AND payment_status = 'pending'
       RETURNING *`,
      [transactionId, providerId]
    );
    if (!rows.length) {
      return NextResponse.json(
        { message: 'Only the provider can confirm receipt for a pending payment' },
        { status: 409 }
      );
    }
    return NextResponse.json(rows[0]);
  } catch (error) {
    console.error('Failed to confirm payment:', error);
    return NextResponse.json({ message: 'Unable to confirm payment' }, { status: 500 });
  }
}
