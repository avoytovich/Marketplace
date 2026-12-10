import { neon } from '@neondatabase/serverless';
import { NextRequest, NextResponse } from 'next/server';
import { getRouteUserId } from '@/utils/route-user';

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
           ORDER BY r.created_at DESC`
        );

    return NextResponse.json(requests);
  } catch (error) {
    console.error('Failed to fetch needs:', error);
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
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const category = typeof body.category === 'string' ? body.category.trim() : '';
    const description =
      typeof body.description === 'string' ? body.description.trim() : '';
    const location = typeof body.location === 'string' ? body.location.trim() : '';
    const budgetMin =
      body.budget_min == null || body.budget_min === ''
        ? null
        : Number(body.budget_min);
    const budgetMax =
      body.budget_max == null || body.budget_max === ''
        ? null
        : Number(body.budget_max);

    if (!title || !category || description.length < 10) {
      return NextResponse.json(
        { message: 'Title, category, and a description of at least 10 characters are required' },
        { status: 400 }
      );
    }
    if (
      (budgetMin !== null && (!Number.isFinite(budgetMin) || budgetMin < 0)) ||
      (budgetMax !== null &&
        (!Number.isInteger(budgetMax) || !Number.isFinite(budgetMax) || budgetMax < 0)) ||
      (budgetMin !== null && !Number.isInteger(budgetMin)) ||
      (budgetMin !== null && budgetMax !== null && budgetMin > budgetMax)
    ) {
      return NextResponse.json(
        { message: 'Enter a valid budget range' },
        { status: 400 }
      );
    }

    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    const rows = await sql.query(
      `INSERT INTO requests
         (user_id, title, category, budget_min, budget_max, description, location, status, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'open', NOW())
       RETURNING *`,
      [userId, title, category, budgetMin, budgetMax, description, location || null]
    );

    return NextResponse.json(rows[0], { status: 201 });
  } catch (error) {
    console.error('Failed to create need:', error);
    return NextResponse.json({ message: 'Unable to create need' }, { status: 500 });
  }
}
