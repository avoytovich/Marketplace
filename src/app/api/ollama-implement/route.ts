import { NextRequest, NextResponse } from 'next/server';
import { verifyToken } from '@/utils/auth';
import { getTokenFromCookie, getTokenFromHeader } from '@/utils/auth';
import { generateImplementation, isOllamaAvailable } from '@/lib/ollama';
import {
  getRepositoryContext,
  formatContextForPrompt,
} from '@/utils/repository-context';
import {
  IMPLEMENT_SYSTEM_PROMPT,
  IMPLEMENT_USER_PROMPT,
} from '@/utils/prompts';
import { parseImplementationOutput } from '@/utils/diff-parser';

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
    const { plan } = body;

    if (!plan || typeof plan !== 'string') {
      return NextResponse.json(
        { error: 'plan field is required and must be a string' },
        { status: 400 }
      );
    }

    if (plan.length > 10000) {
      return NextResponse.json(
        { error: 'Plan too long (max 10000 characters)' },
        { status: 400 }
      );
    }

    // Get repository context
    const repoContext = await getRepositoryContext();
    const formattedContext = formatContextForPrompt(repoContext, {
      forImplementation: true,
    });

    // Generate implementation
    const implementation = await generateImplementation(
      IMPLEMENT_SYSTEM_PROMPT,
      IMPLEMENT_USER_PROMPT(plan, formattedContext),
      undefined,
      180000 // 3 minute timeout for implementation
    );

    console.log(
      'Raw Ollama implementation response:',
      implementation.substring(0, 500)
    );

    // Parse implementation output to extract files and diffs
    const parsedFiles = parseImplementationOutput(implementation);
    console.log(
      'Parsed files:',
      parsedFiles.length,
      parsedFiles.map((f) => f.filePath)
    );

    return NextResponse.json(
      {
        success: true,
        implementation,
        files: parsedFiles,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('Implementation generation error:', error);

    if (error instanceof Error) {
      if (error.message.includes('timeout')) {
        return NextResponse.json(
          {
            error:
              'Implementation generation timeout. Please try again or with a simpler plan.',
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
      {
        error:
          message || 'Failed to generate implementation. Please try again.',
      },
      { status: 500 }
    );
  }
}
