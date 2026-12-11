import { neon } from '@neondatabase/serverless';
import { NextRequest, NextResponse } from 'next/server';
import { getRouteUserId } from '@/utils/route-user';

export async function GET(request: NextRequest) {
  const userId = getRouteUserId(request);
  const proposalId = Number(request.nextUrl.searchParams.get('proposal_id'));
  if (!userId) {
    return NextResponse.json({ message: 'Authentication required' }, { status: 401 });
  }
  if (!Number.isSafeInteger(proposalId) || proposalId < 1) {
    return NextResponse.json({ message: 'A valid offer is required' }, { status: 400 });
  }

  try {
    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    const reviews = await sql.query(
      `SELECT rv.*, u.username AS provider_name
       FROM reviews rv
       JOIN proposals p ON p.proposal_id = rv.proposal_id
       JOIN users u ON u.user_id = rv.to_user_id
       WHERE rv.proposal_id = $1
         AND EXISTS (
           SELECT 1 FROM requests r
           WHERE r.request_id = p.request_id
             AND (r.user_id = $2 OR p.seller_id = $2)
         )`,
      [proposalId, userId]
    );
    return NextResponse.json(reviews);
  } catch (error) {
    console.error('Failed to load review:', error);
    return NextResponse.json({ message: 'Unable to load review' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const requesterId = getRouteUserId(request);
  if (!requesterId) {
    return NextResponse.json({ message: 'Authentication required' }, { status: 401 });
  }

  try {
    let body: Record<string, unknown>;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ message: 'Invalid request body' }, { status: 400 });
    }
    const proposalId = Number(body.proposal_id);
    const rating = Number(body.rating);
    const comment =
      typeof body.comment === 'string' ? body.comment.trim() : null;
    if (
      !Number.isSafeInteger(proposalId) ||
      proposalId < 1 ||
      !Number.isInteger(rating) ||
      rating < 1 ||
      rating > 5
    ) {
      return NextResponse.json({ message: 'Choose a valid offer and a rating from 1 to 5' }, { status: 400 });
    }
    if (comment && comment.length > 2000) {
      return NextResponse.json({ message: 'Review comments must be 2000 characters or fewer' }, { status: 400 });
    }

    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    const rows = await sql.query(
      `INSERT INTO reviews (proposal_id, from_user_id, to_user_id, rating, comment, created_at)
       SELECT p.proposal_id, r.user_id, p.seller_id, $2, $3, NOW()
       FROM proposals p
       JOIN requests r ON r.request_id = p.request_id
       JOIN transactions t ON t.proposal_id = p.proposal_id
       WHERE p.proposal_id = $1
         AND p.status = 'accepted'
         AND r.status = 'done'
         AND r.user_id = $4
         AND t.funding_status = 'paid_out'
         AND t.payment_status = 'completed'
       ON CONFLICT (proposal_id, from_user_id) DO NOTHING
       RETURNING *`,
      [proposalId, rating, comment, requesterId]
    );
    if (!rows.length) {
      return NextResponse.json(
        { message: 'A review can be submitted only once by the requester after completion' },
        { status: 409 }
      );
    }
    return NextResponse.json(rows[0], { status: 201 });
  } catch (error) {
    console.error('Failed to submit review:', error);
    return NextResponse.json({ message: 'Unable to submit review' }, { status: 500 });
  }
}
