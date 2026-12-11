import { neon } from '@neondatabase/serverless';
import { NextRequest, NextResponse } from 'next/server';
import { getRouteUserId } from '@/utils/route-user';
import {
  getPendingSimulationCheckout,
  resolveSimulationCheckout,
  type SimulationOutcome,
  SimulationError,
} from '@/lib/payments/simulation';
import { isSimulationModeEnabled } from '@/lib/payments/mode';

function unavailable() {
  return NextResponse.json(
    {
      message:
        'Local payment simulation is available only in development mode.',
    },
    { status: 503 }
  );
}

function errorResponse(error: unknown) {
  if (error instanceof SimulationError) {
    return NextResponse.json(
      { message: error.message },
      { status: error.status }
    );
  }
  console.error('Payment simulation request failed:', error);
  return NextResponse.json(
    { message: 'Unable to complete the simulated payment action.' },
    { status: 500 }
  );
}

function isSimulationOutcome(value: unknown): value is SimulationOutcome {
  return value === 'success' || value === 'failure' || value === 'cancelled';
}

export async function GET(request: NextRequest) {
  if (!isSimulationModeEnabled()) return unavailable();
  const requesterId = getRouteUserId(request);
  if (!requesterId) {
    return NextResponse.json(
      { message: 'Authentication required' },
      { status: 401 }
    );
  }

  const requestId = Number(request.nextUrl.searchParams.get('request_id'));
  if (!Number.isSafeInteger(requestId) || requestId < 1) {
    return NextResponse.json(
      { message: 'Invalid request id' },
      { status: 400 }
    );
  }
  try {
    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    return NextResponse.json(
      await getPendingSimulationCheckout(sql, requesterId, requestId)
    );
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  if (!isSimulationModeEnabled()) return unavailable();
  const requesterId = getRouteUserId(request);
  if (!requesterId) {
    return NextResponse.json(
      { message: 'Authentication required' },
      { status: 401 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { message: 'Invalid request body' },
      { status: 400 }
    );
  }
  const attemptId = Number(body.attempt_id);
  const outcome = body.outcome;
  if (
    !Number.isSafeInteger(attemptId) ||
    attemptId < 1 ||
    !isSimulationOutcome(outcome)
  ) {
    return NextResponse.json(
      { message: 'Provide a valid checkout attempt and simulation outcome.' },
      { status: 400 }
    );
  }

  try {
    const sql = neon(`${process.env.DATABASE_DATABASE_URL}`);
    const result = await resolveSimulationCheckout(
      sql,
      requesterId,
      attemptId,
      outcome
    );
    return NextResponse.json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
