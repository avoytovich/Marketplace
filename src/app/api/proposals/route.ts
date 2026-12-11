import { neon } from '@neondatabase/serverless';
import { NextRequest, NextResponse } from 'next/server';
import { getRouteUserId } from '@/utils/route-user';
import {
  groszToDecimal,
  parsePlnToGrosz,
  PAYMENT_TERMS_VERSION,
} from '@/lib/payments/pricing';
import { isMissingDatabaseSchemaError } from '@/lib/payments/schema-readiness';

export async function GET(request: NextRequest) {
  const userId = getRouteUserId(request);
  if (!userId) {
    return NextResponse.json({ message: 'Authentication required' }, { status: 401 });
  }

  try {
    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    const mine = request.nextUrl.searchParams.get('mine') === '1';

    if (mine) {
      const proposals = await sql.query(
        `SELECT p.*, r.title AS request_title, r.status AS request_status,
                u.username AS requester_name
         FROM proposals p
         JOIN requests r ON r.request_id = p.request_id
         JOIN users u ON u.user_id = r.user_id
         WHERE p.seller_id = $1
         ORDER BY p.created_at DESC`,
        [userId]
      );
      return NextResponse.json(proposals);
    }

    const requestId = Number(request.nextUrl.searchParams.get('request_id'));
    if (!Number.isSafeInteger(requestId) || requestId < 1) {
      return NextResponse.json({ message: 'A valid need_id is required' }, { status: 400 });
    }

    const proposals = await sql.query(
      `SELECT p.*, u.username AS provider_name
       FROM proposals p
       JOIN requests r ON r.request_id = p.request_id
       JOIN users u ON u.user_id = p.seller_id
       WHERE p.request_id = $1
         AND (r.user_id = $2 OR p.seller_id = $2)
       ORDER BY p.created_at ASC`,
      [requestId, userId]
    );
    return NextResponse.json(proposals);
  } catch (error) {
    console.error('Failed to fetch offers:', error);
    return NextResponse.json({ message: 'Unable to load offers' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const userId = getRouteUserId(request);
  if (!userId) {
    return NextResponse.json({ message: 'Authentication required' }, { status: 401 });
  }

  try {
    let body: Record<string, unknown>;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ message: 'Invalid request body' }, { status: 400 });
    }
    const requestId = Number(body.request_id);
    const priceGrosz = parsePlnToGrosz(body.price);
    const deliveryDays = Number(body.delivery_days);
    const estimatedTime =
      typeof body.estimated_time === 'string' ? body.estimated_time.trim() : '';
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    const portfolioUrl =
      typeof body.portfolio_url === 'string' && body.portfolio_url.trim()
        ? body.portfolio_url.trim()
        : null;

    if (
      !Number.isSafeInteger(requestId) ||
      requestId < 1 ||
      priceGrosz === null ||
      !Number.isSafeInteger(deliveryDays) ||
      deliveryDays < 1 ||
      !estimatedTime ||
      message.length < 10 ||
      body.accept_payment_terms !== true
    ) {
      return NextResponse.json(
        { message: 'Provide a valid need, PLN price, whole-day delivery period, payment terms consent, delivery estimate, and message of at least 10 characters' },
        { status: 400 }
      );
    }

    if (portfolioUrl) {
      try {
        new URL(portfolioUrl);
      } catch {
        return NextResponse.json({ message: 'Portfolio URL is invalid' }, { status: 400 });
      }
    }

    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    const rows = await sql.query(
      `WITH eligible_need AS (
         SELECT request_id
         FROM requests
         WHERE request_id = $1
           AND status = 'open'
           AND (needed_by IS NULL
                OR needed_by >= (NOW() AT TIME ZONE 'Europe/Warsaw')::date)
           AND user_id <> $2
         FOR UPDATE
       )
       INSERT INTO proposals
         (request_id, seller_id, price, estimated_time, delivery_days,
          provider_terms_version, provider_terms_accepted_at, message,
          portfolio_url, status, created_at)
       SELECT request_id, $2, $3, $4, $5, $6, NOW(), $7, $8, 'pending', NOW()
       FROM eligible_need
       RETURNING *`,
      [
        requestId,
        userId,
        groszToDecimal(priceGrosz),
        estimatedTime,
        deliveryDays,
        PAYMENT_TERMS_VERSION,
        message,
        portfolioUrl,
      ]
    );

    if (!rows.length) {
      return NextResponse.json(
        { message: 'This need is closed, does not exist, or belongs to you' },
        { status: 409 }
      );
    }

    return NextResponse.json(rows[0], { status: 201 });
  } catch (error) {
    console.error('Failed to submit offer:', error);
    if (isMissingDatabaseSchemaError(error)) {
      return NextResponse.json(
        {
          message:
            'Offer submission is unavailable because the marketplace payment schema is not installed. Verify DATABASE_DATABASE_URL, run npm run db:migrate:marketplace, and try again.',
        },
        { status: 503 }
      );
    }
    return NextResponse.json({ message: 'Unable to submit offer' }, { status: 500 });
  }
}
