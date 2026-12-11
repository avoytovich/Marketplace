import { neon } from '@neondatabase/serverless';
import { NextRequest, NextResponse } from 'next/server';
import { getRouteUserId, getRouteUserRole } from '@/utils/route-user';

type RouteContext = { params: Promise<{ evidenceId: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  const userId = getRouteUserId(request);
  if (!userId) {
    return NextResponse.json({ message: 'Authentication required' }, { status: 401 });
  }
  const { evidenceId: rawEvidenceId } = await context.params;
  const evidenceId = Number(rawEvidenceId);
  if (!Number.isSafeInteger(evidenceId) || evidenceId < 1) {
    return NextResponse.json({ message: 'Invalid evidence id' }, { status: 400 });
  }

  try {
    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    const isAdmin = getRouteUserRole(request) === 'admin';
    const rows = await sql.query(
      `SELECT e.file_name, e.mime_type, e.file_data
       FROM payment_evidence e
       JOIN payment_disputes d ON d.dispute_id = e.dispute_id
       JOIN transactions t ON t.transaction_id = d.transaction_id
       WHERE e.evidence_id = $1
         AND ($2 = TRUE OR t.requester_id = $3 OR t.provider_id = $3)`,
      [evidenceId, isAdmin, userId]
    );
    if (!rows.length) {
      return NextResponse.json({ message: 'Evidence not found' }, { status: 404 });
    }

    const file = rows[0] as {
      file_name: string;
      mime_type: string;
      file_data: Uint8Array | Buffer;
    };
    const bytes = Buffer.isBuffer(file.file_data)
      ? file.file_data
      : Buffer.from(file.file_data);
    return new NextResponse(bytes, {
      headers: {
        'Content-Type': file.mime_type,
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.file_name)}`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    console.error('Failed to access private dispute evidence:', error);
    return NextResponse.json(
      { message: 'Unable to retrieve dispute evidence.' },
      { status: 500 }
    );
  }
}
