import { neon } from '@neondatabase/serverless';
import { NextRequest, NextResponse } from 'next/server';
import { getRouteUserId, getRouteUserRole } from '@/utils/route-user';

function isProviderId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(value);
}

export async function GET(request: NextRequest) {
  const adminId = getRouteUserId(request);
  if (!adminId) {
    return NextResponse.json({ message: 'Authentication required' }, { status: 401 });
  }
  if (getRouteUserRole(request) !== 'admin') {
    return NextResponse.json({ message: 'Administrator access required' }, { status: 403 });
  }

  try {
    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    const accounts = await sql.query(
      `SELECT a.user_id, u.username, a.provider_account_id,
              a.balance_account_id, a.transfer_instrument_id,
              a.onboarding_status, a.payouts_enabled, a.updated_at
       FROM payment_provider_accounts a
       JOIN users u ON u.user_id = a.user_id
       WHERE a.provider = 'adyen'
       ORDER BY u.username`
    );
    return NextResponse.json(accounts);
  } catch (error) {
    console.error('Failed to load provider payment accounts:', error);
    return NextResponse.json(
      { message: 'Unable to load provider payment accounts.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const adminId = getRouteUserId(request);
  if (!adminId) {
    return NextResponse.json({ message: 'Authentication required' }, { status: 401 });
  }
  if (getRouteUserRole(request) !== 'admin') {
    return NextResponse.json({ message: 'Administrator access required' }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: 'Invalid request body' }, { status: 400 });
  }
  const userId = Number(body.user_id);
  if (
    !Number.isSafeInteger(userId) ||
    userId < 1 ||
    !isProviderId(body.provider_account_id) ||
    !isProviderId(body.balance_account_id) ||
    !isProviderId(body.transfer_instrument_id)
  ) {
    return NextResponse.json(
      { message: 'Provide a valid provider user and Adyen account, balance account, and transfer instrument ids.' },
      { status: 400 }
    );
  }

  try {
    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    const rows = await sql.query(
      `INSERT INTO payment_provider_accounts
         (user_id, provider, provider_account_id, balance_account_id,
          transfer_instrument_id, onboarding_status, payouts_enabled,
          created_at, updated_at)
       SELECT u.user_id, 'adyen', $2, $3, $4, 'pending', FALSE, NOW(), NOW()
       FROM users u
       WHERE u.user_id = $1
       ON CONFLICT (user_id)
       DO UPDATE SET provider = 'adyen',
                     provider_account_id = EXCLUDED.provider_account_id,
                     balance_account_id = EXCLUDED.balance_account_id,
                     transfer_instrument_id = EXCLUDED.transfer_instrument_id,
                     onboarding_status = 'pending',
                     payouts_enabled = FALSE,
                     updated_at = NOW()
       RETURNING user_id, provider_account_id, balance_account_id,
                 transfer_instrument_id, onboarding_status, payouts_enabled`,
      [
        userId,
        body.provider_account_id,
        body.balance_account_id,
        body.transfer_instrument_id,
      ]
    );
    if (!rows.length) {
      return NextResponse.json({ message: 'Provider account owner not found.' }, { status: 404 });
    }
    await sql.query(
      `INSERT INTO payment_audit_log
         (actor_id, event_type, details)
       VALUES ($1, 'provider_payment_account_mapped',
               jsonb_build_object('provider_user_id', $2))`,
      [adminId, userId]
    );
    return NextResponse.json(rows[0], { status: 201 });
  } catch (error) {
    console.error('Failed to map provider payment account:', error);
    return NextResponse.json(
      { message: 'Unable to map provider payment account.' },
      { status: 500 }
    );
  }
}
