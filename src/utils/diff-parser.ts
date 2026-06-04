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
 * Handles simple format: filename: path or filename-diff: path followed by raw content
 */
export function parseImplementationOutput(output: string): DiffFile[] {
  const files: DiffFile[] = [];
  const lines = output.split('\n');
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();

    // Check for filename: or filename-diff: markers
    if (line.startsWith('filename:') || line.startsWith('filename-diff:')) {
      const isModify = line.startsWith('filename-diff:');
      const pathMatch = line.match(/filename(?:-diff)?:\s*(.+)/);

      if (!pathMatch) {
        i++;
        continue;
      }

      const filePath = pathMatch[1].trim();
      i++;

      // Collect content until the next filename: / filename-diff: or end of output
      const contentLines: string[] = [];

      while (i < lines.length) {
        const nextLine = lines[i];

        // Stop at next file marker
        if (
          nextLine.trim().startsWith('filename:') ||
          nextLine.trim().startsWith('filename-diff:')
        ) {
          break;
        }

        contentLines.push(nextLine);
        i++;
      }

      const content = contentLines.join('\n').trim();

      if (content) {
        files.push({
          filePath,
          type: isModify ? 'modify' : 'create',
          ...(isModify
            ? { diff: content, ...parseDiffContent(content) }
            : { content }),
        });
      }

      // Don't increment i here since we're already at the next marker or end
      continue;
    }

    i++;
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
