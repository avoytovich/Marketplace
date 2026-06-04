'use client';

import React from 'react';
import { formatDiffForDisplay, DiffFile } from '@/utils/diff-parser';

interface DiffViewerProps {
  file: DiffFile;
  onCopy?: (content: string) => void;
}

export default function DiffViewer({ file, onCopy }: DiffViewerProps) {
  const isCreate = file.type === 'create';
  const displayDiff = isCreate ? file.content : file.diff;

  if (!displayDiff) {
    return null;
  }

  const diffLines = isCreate
    ? file.content!.split('\n').map((line) => ({
        type: 'context' as const,
        content: line,
      }))
    : formatDiffForDisplay(file.diff || '', file.oldContent, file.newContent)
        .lines;

  const getLineColor = (type: string) => {
    switch (type) {
      case 'add':
        return 'bg-green-50 border-l-4 border-green-500 text-green-900';
      case 'remove':
        return 'bg-red-50 border-l-4 border-red-500 text-red-900 line-through';
      case 'context':
        return 'bg-gray-50 border-l-4 border-gray-300 text-gray-700';
      default:
        return 'bg-gray-50 text-gray-700';
    }
  };

  const handleCopy = () => {
    const content = isCreate ? file.content! : file.diff!;
    if (onCopy) {
      onCopy(content);
    }
  };

  return (
    <div className="mb-4 border border-gray-200 rounded-lg overflow-hidden">
      <div className="bg-gray-100 px-4 py-3 border-b border-gray-200 flex items-center justify-between">
        <div className="flex-1">
          <div className="font-mono text-sm font-semibold text-gray-900">
            {file.filePath}
          </div>
          <div className="text-xs text-gray-600 mt-1">
            {isCreate ? 'Create new file' : 'Modify existing file'}
          </div>
        </div>
        <button
          onClick={handleCopy}
          className="ml-4 px-3 py-1 bg-blue-500 text-white text-xs rounded hover:bg-blue-600 transition-colors"
        >
          Copy
        </button>
      </div>

      <div className="overflow-x-auto max-h-96 overflow-y-auto">
        <table className="w-full border-collapse font-mono text-xs">
          <tbody>
            {diffLines.map((line, idx) => (
              <tr key={idx} className={getLineColor(line.type)}>
                <td className="text-gray-500 select-none px-2 py-1 w-12 text-right border-r border-gray-300">
                  {idx + 1}
                </td>
                <td className="px-4 py-1 whitespace-pre-wrap break-words">
                  {line.type === 'add'
                    ? '+ '
                    : line.type === 'remove'
                      ? '- '
                      : '  '}
                  <span>{line.content}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {diffLines.length === 0 && (
        <div className="p-4 text-center text-gray-500 text-sm">
          No changes to display
        </div>
      )}
    </div>
  );
}
