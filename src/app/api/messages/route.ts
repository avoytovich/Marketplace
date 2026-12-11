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
    const access = await sql.query(
      `SELECT 1
       FROM proposals p
       JOIN requests r ON r.request_id = p.request_id
       JOIN transactions t ON t.proposal_id = p.proposal_id
       WHERE p.proposal_id = $1
         AND p.status = 'accepted'
         AND t.funding_status <> 'legacy'
         AND (r.user_id = $2 OR p.seller_id = $2)`,
      [proposalId, userId]
    );
    if (!access.length) {
      return NextResponse.json({ message: 'Messages are available only to participants in the accepted offer' }, { status: 403 });
    }

    const messages = await sql.query(
      `SELECT m.message_id, m.proposal_id, m.sender_id, m.receiver_id,
              m.message, m.read_status, m.created_at, u.username AS sender_name
       FROM messages m
       JOIN users u ON u.user_id = m.sender_id
       WHERE m.proposal_id = $1
       ORDER BY m.created_at ASC`,
      [proposalId]
    );
    return NextResponse.json(messages);
  } catch (error) {
    console.error('Failed to load messages:', error);
    return NextResponse.json({ message: 'Unable to load messages' }, { status: 500 });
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
    const proposalId = Number(body.proposal_id);
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!Number.isSafeInteger(proposalId) || proposalId < 1 || !message) {
      return NextResponse.json({ message: 'A valid offer and message are required' }, { status: 400 });
    }
    if (message.length > 4000) {
      return NextResponse.json({ message: 'Messages must be 4000 characters or fewer' }, { status: 400 });
    }

    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    const rows = await sql.query(
      `WITH eligible_thread AS (
         SELECT p.proposal_id,
                CASE WHEN r.user_id = $2 THEN p.seller_id ELSE r.user_id END AS receiver_id
         FROM proposals p
         JOIN requests r ON r.request_id = p.request_id
         JOIN transactions t ON t.proposal_id = p.proposal_id
         WHERE p.proposal_id = $1
           AND p.status = 'accepted'
           AND t.funding_status <> 'legacy'
           AND (r.user_id = $2 OR p.seller_id = $2)
       )
       INSERT INTO messages
         (sender_id, receiver_id, proposal_id, message, read_status, created_at)
       SELECT $2, receiver_id, proposal_id, $3, FALSE, NOW()
       FROM eligible_thread
       RETURNING *`,
      [proposalId, userId, message]
    );
    if (!rows.length) {
      return NextResponse.json({ message: 'Messages are available only to participants in the accepted offer' }, { status: 403 });
    }
    return NextResponse.json(rows[0], { status: 201 });
  } catch (error) {
    console.error('Failed to send message:', error);
    return NextResponse.json({ message: 'Unable to send message' }, { status: 500 });
  }
}
