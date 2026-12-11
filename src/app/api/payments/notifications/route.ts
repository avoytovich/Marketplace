import { neon } from '@neondatabase/serverless';
import { NextRequest, NextResponse } from 'next/server';
import { getRouteUserId } from '@/utils/route-user';

export async function GET(request: NextRequest) {
  const userId = getRouteUserId(request);
  if (!userId) {
    return NextResponse.json({ message: 'Authentication required' }, { status: 401 });
  }
  try {
    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    const notifications = await sql.query(
      `SELECT notification_id, transaction_id, notification_type,
              message, created_at, read_at
       FROM payment_notifications
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 20`,
      [userId]
    );
    return NextResponse.json(notifications);
  } catch (error) {
    console.error('Failed to load payment notifications:', error);
    return NextResponse.json(
      { message: 'Unable to load payment notifications.' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const userId = getRouteUserId(request);
  if (!userId) {
    return NextResponse.json({ message: 'Authentication required' }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: 'Invalid request body' }, { status: 400 });
  }
  const notificationId = Number(body.notification_id);
  if (!Number.isSafeInteger(notificationId) || notificationId < 1) {
    return NextResponse.json({ message: 'Invalid notification id' }, { status: 400 });
  }

  try {
    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    const rows = await sql.query(
      `UPDATE payment_notifications
       SET read_at = COALESCE(read_at, NOW())
       WHERE notification_id = $1 AND user_id = $2
       RETURNING notification_id, read_at`,
      [notificationId, userId]
    );
    if (!rows.length) {
      return NextResponse.json({ message: 'Notification not found' }, { status: 404 });
    }
    return NextResponse.json(rows[0]);
  } catch (error) {
    console.error('Failed to update payment notification:', error);
    return NextResponse.json(
      { message: 'Unable to update payment notification.' },
      { status: 500 }
    );
  }
}
