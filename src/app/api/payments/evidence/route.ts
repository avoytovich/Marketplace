import { neon } from '@neondatabase/serverless';
import { NextRequest, NextResponse } from 'next/server';
import { getRouteUserId, getRouteUserRole } from '@/utils/route-user';

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png']);

export async function GET(request: NextRequest) {
  const userId = getRouteUserId(request);
  if (!userId) {
    return NextResponse.json({ message: 'Authentication required' }, { status: 401 });
  }
  const disputeId = Number(request.nextUrl.searchParams.get('dispute_id'));
  if (!Number.isSafeInteger(disputeId) || disputeId < 1) {
    return NextResponse.json({ message: 'A valid dispute id is required.' }, { status: 400 });
  }

  try {
    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    const isAdmin = getRouteUserRole(request) === 'admin';
    const evidence = await sql.query(
      `SELECT e.evidence_id, e.dispute_id, e.uploader_id, u.username AS uploader_name,
              e.file_name, e.mime_type, e.file_size, e.uploaded_at
       FROM payment_evidence e
       JOIN payment_disputes d ON d.dispute_id = e.dispute_id
       JOIN transactions t ON t.transaction_id = d.transaction_id
       JOIN users u ON u.user_id = e.uploader_id
       WHERE e.dispute_id = $1
         AND ($2 = TRUE OR t.requester_id = $3 OR t.provider_id = $3)
       ORDER BY e.uploaded_at ASC`,
      [disputeId, isAdmin, userId]
    );
    return NextResponse.json(evidence);
  } catch (error) {
    console.error('Failed to list private dispute evidence:', error);
    return NextResponse.json(
      { message: 'Unable to list dispute evidence.' },
      { status: 500 }
    );
  }
}

function hasExpectedSignature(type: string, bytes: Uint8Array): boolean {
  if (type === 'application/pdf') {
    return new TextDecoder().decode(bytes.slice(0, 5)) === '%PDF-';
  }
  if (type === 'image/png') {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47
    );
  }
  return (
    type === 'image/jpeg' &&
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  );
}

export async function POST(request: NextRequest) {
  const userId = getRouteUserId(request);
  if (!userId) {
    return NextResponse.json({ message: 'Authentication required' }, { status: 401 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ message: 'Invalid evidence upload.' }, { status: 400 });
  }
  const disputeId = Number(form.get('dispute_id'));
  const uploaded = form.get('file');
  if (
    !Number.isSafeInteger(disputeId) ||
    disputeId < 1 ||
    !(uploaded instanceof File)
  ) {
    return NextResponse.json(
      { message: 'A valid dispute and evidence file are required.' },
      { status: 400 }
    );
  }
  if (
    uploaded.size < 1 ||
    uploaded.size > MAX_FILE_SIZE ||
    !ALLOWED_TYPES.has(uploaded.type)
  ) {
    return NextResponse.json(
      { message: 'Evidence must be a PDF, JPEG, or PNG file no larger than 10 MB.' },
      { status: 400 }
    );
  }

  const bytes = new Uint8Array(await uploaded.arrayBuffer());
  if (!hasExpectedSignature(uploaded.type, bytes)) {
    return NextResponse.json(
      { message: 'The file contents do not match the selected file type.' },
      { status: 400 }
    );
  }

  const fileName = uploaded.name
    .replace(/[\\/\u0000-\u001f]/g, '_')
    .slice(0, 200);
  try {
    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    const isAdmin = getRouteUserRole(request) === 'admin';
    const rows = await sql.query(
      `INSERT INTO payment_evidence
         (dispute_id, uploader_id, file_name, mime_type, file_data, file_size)
       SELECT d.dispute_id, $2, $3, $4, decode($5, 'base64'), $6
       FROM payment_disputes d
       JOIN transactions t ON t.transaction_id = d.transaction_id
       WHERE d.dispute_id = $1
         AND d.status <> 'resolved'
         AND ($7 = TRUE OR t.requester_id = $2 OR t.provider_id = $2)
       RETURNING evidence_id, dispute_id, uploader_id, file_name, mime_type,
                 file_size, uploaded_at`,
      [
        disputeId,
        userId,
        fileName || 'evidence',
        uploaded.type,
        Buffer.from(bytes).toString('base64'),
        bytes.byteLength,
        isAdmin,
      ]
    );
    if (!rows.length) {
      return NextResponse.json(
        { message: 'Only case participants or administrators may add evidence.' },
        { status: 403 }
      );
    }
    await sql.query(
      `INSERT INTO payment_audit_log
         (transaction_id, actor_id, event_type, details)
       SELECT transaction_id, $2, 'dispute_evidence_added',
              jsonb_build_object('evidence_id', $3)
       FROM payment_disputes WHERE dispute_id = $1`,
      [disputeId, userId, rows[0].evidence_id]
    );
    return NextResponse.json(rows[0], { status: 201 });
  } catch (error) {
    console.error('Failed to store private dispute evidence:', error);
    return NextResponse.json(
      { message: 'Unable to store dispute evidence.' },
      { status: 500 }
    );
  }
}
