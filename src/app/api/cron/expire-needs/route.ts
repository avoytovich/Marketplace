import { neon } from '@neondatabase/serverless';
import { NextRequest, NextResponse } from 'next/server';
import { isAuthorizedCronRequest } from '@/utils/cron-auth';

export async function GET(request: NextRequest) {
  if (!isAuthorizedCronRequest(request)) {
    return NextResponse.json({ message: 'Not authorized' }, { status: 401 });
  }

  try {
    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    const expired = await sql.query(
      `UPDATE requests
       SET status = 'expired'
       WHERE status = 'open'
         AND needed_by < (NOW() AT TIME ZONE 'Europe/Warsaw')::date
       RETURNING request_id`
    );

    return NextResponse.json({ expired_needs: expired.length });
  } catch (error) {
    console.error('Failed to expire needs:', error);
    return NextResponse.json(
      { message: 'Unable to expire needs.' },
      { status: 500 }
    );
  }
}
