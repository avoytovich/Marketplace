import { NextRequest, NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import { dirname, join } from 'path';
import {
  getTokenFromCookie,
  getTokenFromHeader,
  verifyToken,
} from '@/utils/auth';
import { DiffFile } from '@/utils/diff-parser';

async function ensureDirExists(filePath: string) {
  const dir = dirname(filePath);
  try {
    await fs.mkdir(dir, { recursive: true });
  } catch (e) {
    // ignore
  }
}

function tryReplaceOnce(target: string, oldChunk: string, newChunk: string) {
  const idx = target.indexOf(oldChunk);
  if (idx === -1) return null;
  return target.slice(0, idx) + newChunk + target.slice(idx + oldChunk.length);
}

export async function POST(request: NextRequest) {
  try {
    const cookieToken = getTokenFromCookie(request);
    const headerToken = getTokenFromHeader(request);
    const token = cookieToken || headerToken;

    if (!token)
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );

    try {
      await verifyToken(token);
    } catch {
      return NextResponse.json(
        { error: 'Invalid or expired token' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const files: DiffFile[] = body.files;
    if (!Array.isArray(files))
      return NextResponse.json(
        { error: 'files array required' },
        { status: 400 }
      );

    const projectRoot = process.cwd();
    const results: Array<{
      filePath: string;
      applied: boolean;
      reason?: string;
    }> = [];

    for (const f of files) {
      try {
        const relativePath = f.filePath.replace(/^\/*/, '');
        const absPath = join(projectRoot, relativePath);

        if (f.type === 'create') {
          await ensureDirExists(absPath);
          await fs.writeFile(absPath, f.content ?? '');
          results.push({ filePath: relativePath, applied: true });
          continue;
        }

        // modify
        let existing = '';
        try {
          existing = await fs.readFile(absPath, 'utf-8');
        } catch {
          // file missing: create with newContent or diff
          await ensureDirExists(absPath);
          const toWrite = f.newContent ?? f.content ?? f.diff ?? '';
          await fs.writeFile(absPath, toWrite);
          results.push({
            filePath: relativePath,
            applied: true,
            reason: 'created (missing)',
          });
          continue;
        }

        // If a parsed newContent and oldContent exist, try exact replacement
        if (f.oldContent && f.newContent) {
          const replaced = tryReplaceOnce(existing, f.oldContent, f.newContent);
          if (replaced !== null) {
            await fs.writeFile(absPath, replaced);
            results.push({
              filePath: relativePath,
              applied: true,
              reason: 'replaced oldContent',
            });
            continue;
          }
        }

        // If diff looks like unified diff, attempt to use newContent if it's full file-ish
        const candidate = f.newContent ?? f.content ?? f.diff ?? '';
        // Heuristic: if candidate contains import/export or starts with / or contains < or {, consider it a full file
        if (
          candidate &&
          (candidate.split('\n').length > existing.split('\n').length ||
            /import |export |^<|^\s*\//m.test(candidate))
        ) {
          await fs.writeFile(absPath, candidate);
          results.push({
            filePath: relativePath,
            applied: true,
            reason: 'replaced with candidate (heuristic)',
          });
          continue;
        }

        // As fallback, try to append the diff snippet if not found
        const snippet = candidate.trim();
        if (snippet && !existing.includes(snippet)) {
          const newText = existing + '\n\n' + snippet + '\n';
          await fs.writeFile(absPath, newText);
          results.push({
            filePath: relativePath,
            applied: true,
            reason: 'appended snippet',
          });
          continue;
        }

        // Nothing applied
        results.push({
          filePath: relativePath,
          applied: false,
          reason: 'no-op (already contains snippet or no suitable replacement)',
        });
      } catch (err) {
        results.push({
          filePath: f.filePath,
          applied: false,
          reason: String(err),
        });
      }
    }

    return NextResponse.json({ success: true, results }, { status: 200 });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
