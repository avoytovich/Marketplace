import { neon } from '@neondatabase/serverless';
import { NextRequest, NextResponse } from 'next/server';
import { getRouteUserId, getRouteUserRole } from '@/utils/route-user';

type RouteContext = { params: Promise<{ userId: string }> };

export async function PATCH(request: NextRequest, context: RouteContext) {
  const adminId = getRouteUserId(request);
  if (!adminId) {
    return NextResponse.json({ message: 'Authentication required' }, { status: 401 });
  }
  if (getRouteUserRole(request) !== 'admin') {
    return NextResponse.json({ message: 'Administrator access required' }, { status: 403 });
  }

  const { userId: rawUserId } = await context.params;
  const userId = Number(rawUserId);
  if (!Number.isSafeInteger(userId) || userId < 1) {
    return NextResponse.json({ message: 'Invalid provider user id' }, { status: 400 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: 'Invalid request body' }, { status: 400 });
  }
  const onboardingStatus = body.onboarding_status;
  const payoutsEnabled = body.payouts_enabled === true;
  if (
    (onboardingStatus !== 'pending' &&
      onboardingStatus !== 'active' &&
      onboardingStatus !== 'rejected') ||
    (onboardingStatus === 'active' &&
      (body.verified_in_adyen !== true || !payoutsEnabled))
  ) {
    return NextResponse.json(
      { message: 'Active status requires administrator confirmation of Adyen verification and payout enablement.' },
      { status: 400 }
    );
  }

  try {
    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    const rows = await sql.query(
      `UPDATE payment_provider_accounts
       SET onboarding_status = $2,
           payouts_enabled = ($3 AND $2 = 'active'),
           updated_at = NOW()
       WHERE user_id = $1 AND provider = 'adyen'
       RETURNING user_id, provider_account_id, balance_account_id,
                 transfer_instrument_id, onboarding_status, payouts_enabled`,
      [userId, onboardingStatus, payoutsEnabled]
    );
    if (!rows.length) {
      return NextResponse.json(
        { message: 'Provider payment account has not been mapped.' },
        { status: 404 }
      );
    }
    await sql.query(
      `INSERT INTO payment_audit_log
         (actor_id, event_type, details)
       VALUES ($1, 'provider_payment_account_status_changed',
               jsonb_build_object(
                 'provider_user_id', $2,
                 'onboarding_status', $3,
                 'payouts_enabled', $4
               ))`,
      [adminId, userId, onboardingStatus, payoutsEnabled]
    );
    return NextResponse.json(rows[0]);
  } catch (error) {
    console.error('Failed to update provider payment account:', error);
    return NextResponse.json(
      { message: 'Unable to update provider payment account.' },
      { status: 500 }
    );
  }
}
