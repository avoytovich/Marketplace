import { NextRequest, NextResponse } from 'next/server';
import { verifyToken } from '@/utils/auth';
import { getTokenFromCookie, getTokenFromHeader } from '@/utils/auth';
import { generatePlan, isOllamaAvailable } from '@/lib/ollama';
import {
  getRepositoryContext,
  formatContextForPrompt,
} from '@/utils/repository-context';
import { PLAN_SYSTEM_PROMPT, PLAN_USER_PROMPT } from '@/utils/prompts';

export async function POST(request: NextRequest) {
  try {
    // Verify authentication
    const cookieToken = getTokenFromCookie(request);
    const headerToken = getTokenFromHeader(request);
    const token = cookieToken || headerToken;

    if (!token) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    try {
      await verifyToken(token);
    } catch {
      return NextResponse.json(
        { error: 'Invalid or expired token' },
        { status: 401 }
      );
    }

    // Check Ollama availability
    const available = await isOllamaAvailable();
    if (!available) {
      return NextResponse.json(
        {
          error: 'Ollama service is not available. Please start Ollama server.',
        },
        { status: 503 }
      );
    }

    // Get request body
    const body = await request.json();
    const { request: userRequest } = body;

    if (!userRequest || typeof userRequest !== 'string') {
      return NextResponse.json(
        { error: 'request field is required and must be a string' },
        { status: 400 }
      );
    }

    if (userRequest.length > 5000) {
      return NextResponse.json(
        { error: 'Request too long (max 5000 characters)' },
        { status: 400 }
      );
    }

    // Get repository context
    const repoContext = await getRepositoryContext();
    const formattedContext = formatContextForPrompt(repoContext);

    // Generate plan
    const plan = await generatePlan(
      PLAN_SYSTEM_PROMPT,
      PLAN_USER_PROMPT(userRequest, formattedContext)
    );

    return NextResponse.json(
      {
        success: true,
        plan,
        request: userRequest,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('Plan generation error:', error);

    if (error instanceof Error) {
      if (error.message.includes('timeout')) {
        return NextResponse.json(
          {
            error:
              'Plan generation timeout. Please try again or with a simpler request.',
          },
          { status: 504 }
        );
      }

      if (error.message.includes('Ollama')) {
        return NextResponse.json({ error: error.message }, { status: 503 });
      }
    }

    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { error: message || 'Failed to generate plan. Please try again.' },
      { status: 500 }
    );
  }
}
