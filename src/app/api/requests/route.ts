import { neon } from '@neondatabase/serverless';
import { NextRequest, NextResponse } from 'next/server';
import { getRouteUserId } from '@/utils/route-user';
import { needSchema } from '@/lib/requests/need-schema';
import { isMissingDatabaseSchemaError } from '@/lib/payments/schema-readiness';

const requestFieldColumns = [
  'reference_url',
  'quantity',
  'condition',
  'delivery_method',
  'needed_by',
];

function isMissingRequestFieldSchemaError(error: unknown) {
  if (
    !isMissingDatabaseSchemaError(error) ||
    typeof error !== 'object' ||
    error === null ||
    !('message' in error) ||
    typeof error.message !== 'string'
  ) {
    return false;
  }

  const message = error.message.toLowerCase();
  return requestFieldColumns.some((column) => message.includes(column));
}

function requestFieldSchemaUnavailable() {
  return NextResponse.json(
    {
      message:
        'Needs are unavailable because the request-fields schema is not installed. Verify DATABASE_DATABASE_URL, run npm run db:migrate:marketplace, and try again.',
    },
    { status: 503 }
  );
}

export async function GET(request: NextRequest) {
  try {
    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    const mine = request.nextUrl.searchParams.get('mine') === '1';
    const userId = mine ? getRouteUserId(request) : null;

    if (mine && !userId) {
      return NextResponse.json({ message: 'Authentication required' }, { status: 401 });
    }

    const requests = mine
      ? await sql.query(
          `SELECT r.*, u.username,
             (SELECT COUNT(*) FROM proposals p
              WHERE p.request_id = r.request_id AND p.status = 'pending')::int AS offer_count
           FROM requests r
           JOIN users u ON u.user_id = r.user_id
           WHERE r.user_id = $1
           ORDER BY r.created_at DESC`,
          [userId]
        )
      : await sql.query(
          `SELECT r.*, u.username,
             (SELECT COUNT(*) FROM proposals p
              WHERE p.request_id = r.request_id AND p.status = 'pending')::int AS offer_count
           FROM requests r
           JOIN users u ON u.user_id = r.user_id
           WHERE r.status = 'open'
             AND (r.needed_by IS NULL
                  OR r.needed_by >= (NOW() AT TIME ZONE 'Europe/Warsaw')::date)
           ORDER BY r.created_at DESC`
        );

    return NextResponse.json(requests);
  } catch (error) {
    console.error('Failed to fetch needs:', error);
    if (isMissingRequestFieldSchemaError(error)) {
      return requestFieldSchemaUnavailable();
    }
    return NextResponse.json({ message: 'Unable to load needs' }, { status: 500 });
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
    const parsed = needSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          message: parsed.error.issues[0]?.message || 'Enter valid need details.',
          errors: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const {
      title,
      category,
      description,
      location,
      budget_min,
      budget_max,
      reference_url,
      quantity,
      condition,
      delivery_method,
      needed_by,
    } = parsed.data;
    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    const rows = await sql.query(
      `INSERT INTO requests
         (user_id, title, category, budget_min, budget_max, description, location,
          reference_url, quantity, condition, delivery_method, needed_by,
          status, created_at)
       SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'open', NOW()
       WHERE $12::date IS NULL
          OR $12::date >= (NOW() AT TIME ZONE 'Europe/Warsaw')::date
       RETURNING *`,
      [
        userId,
        title,
        category,
        budget_min ?? null,
        budget_max ?? null,
        description,
        location ?? null,
        reference_url ?? null,
        quantity ?? null,
        condition ?? null,
        delivery_method ?? null,
        needed_by ?? null,
      ]
    );

    if (!rows.length) {
      return NextResponse.json(
        { message: 'Needed-by date cannot be in the past.' },
        { status: 400 }
      );
    }

    return NextResponse.json(rows[0], { status: 201 });
  } catch (error) {
    console.error('Failed to create need:', error);
    if (isMissingRequestFieldSchemaError(error)) {
      return requestFieldSchemaUnavailable();
    }
    return NextResponse.json({ message: 'Unable to create need' }, { status: 500 });
  }
}
