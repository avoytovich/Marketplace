export interface DiffFile {
  filePath: string;
  type: 'create' | 'modify';
  content?: string;
  diff?: string;
  oldContent?: string;
  newContent?: string;
}

/**
 * Parse implementation code output to extract file diffs
 * Handles both full file content and unified diffs
 */
export function parseImplementationOutput(output: string): DiffFile[] {
  const files: DiffFile[] = [];

  // Match ```filepath: /path patterns
  const filepathRegex = /```filepath:\s*([^\n]+)\n([\s\S]*?)```/g;
  let match;

  while ((match = filepathRegex.exec(output)) !== null) {
    const filePath = match[1].trim();
    const content = match[2].trim();

    files.push({
      filePath,
      type: 'create',
      content,
    });
  }

  // Match ```diff: /path patterns
  const diffRegex = /```diff:\s*([^\n]+)\n([\s\S]*?)```/g;

  while ((match = diffRegex.exec(output)) !== null) {
    const filePath = match[1].trim();
    const diff = match[2].trim();

    files.push({
      filePath,
      type: 'modify',
      diff,
      ...parseDiffContent(diff),
    });
  }

  return files;
}

/**
 * Parse unified diff format to extract old and new content
 */
function parseDiffContent(diffText: string): {
  oldContent?: string;
  newContent?: string;
} {
  const lines = diffText.split('\n');
  const oldLines: string[] = [];
  const newLines: string[] = [];
  let inOld = false;
  let inNew = false;

  for (const line of lines) {
    // Skip diff header lines
    if (
      line.startsWith('---') ||
      line.startsWith('+++') ||
      line.startsWith('@@')
    ) {
      continue;
    }

    if (line.startsWith('-')) {
      oldLines.push(line.substring(1));
      inOld = true;
      inNew = false;
    } else if (line.startsWith('+')) {
      newLines.push(line.substring(1));
      inNew = true;
      inOld = false;
    } else if (line.startsWith(' ')) {
      oldLines.push(line.substring(1));
      newLines.push(line.substring(1));
      inOld = false;
      inNew = false;
    }
  }

  return {
    oldContent: oldLines.length > 0 ? oldLines.join('\n') : undefined,
    newContent: newLines.length > 0 ? newLines.join('\n') : undefined,
  };
}

/**
 * Format a diff for display
 */
export function formatDiffForDisplay(
  diff: string,
  oldContent?: string,
  newContent?: string
): { lines: Array<{ type: 'add' | 'remove' | 'context'; content: string }> } {
  const lines = (diff || '').split('\n');
  const formatted = [];

  for (const line of lines) {
    if (
      line.startsWith('---') ||
      line.startsWith('+++') ||
      line.startsWith('@@')
    ) {
      continue;
    }

    if (line.startsWith('-')) {
      formatted.push({ type: 'remove' as const, content: line.substring(1) });
    } else if (line.startsWith('+')) {
      formatted.push({ type: 'add' as const, content: line.substring(1) });
    } else if (line.startsWith(' ')) {
      formatted.push({ type: 'context' as const, content: line.substring(1) });
    } else if (line.length > 0) {
      formatted.push({ type: 'context' as const, content: line });
    }
  }

  return { lines: formatted };
}
