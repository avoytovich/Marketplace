import { readdir, readFile } from 'fs/promises';
import { join } from 'path';

interface FileInfo {
  path: string;
  size: number;
}

interface RepositoryContext {
  description: string;
  techStack: string;
  architecture: string;
  fileTree: string;
  keyFiles: {
    [key: string]: string;
  };
}

async function getFileTree(
  dir: string,
  prefix = '',
  maxDepth = 2,
  currentDepth = 0
): Promise<string> {
  if (currentDepth >= maxDepth) return '';

  try {
    const entries = await readdir(dir, { withFileTypes: true });
    const filtered = entries.filter(
      (e) =>
        !e.name.startsWith('.') &&
        e.name !== 'node_modules' &&
        e.name !== '.next' &&
        e.name !== 'dist' &&
        e.name !== 'build'
    );

    const lines = await Promise.all(
      filtered.map(async (e, i) => {
        const isLast = i === filtered.length - 1;
        const connector = isLast ? '└── ' : '├── ';
        const childPrefix = isLast ? '    ' : '│   ';
        const fullPath = join(dir, e.name);
        const line = `${prefix}${connector}${e.name}${e.isDirectory() ? '/' : ''}`;

        if (e.isDirectory() && currentDepth < maxDepth - 1) {
          const childTree = await getFileTree(
            fullPath,
            prefix + childPrefix,
            maxDepth,
            currentDepth + 1
          );
          return line + '\n' + childTree;
        }

        return line;
      })
    );

    return lines.filter(Boolean).join('\n');
  } catch {
    return '';
  }
}

async function readFileIfExists(filePath: string): Promise<string> {
  try {
    const content = await readFile(filePath, 'utf-8');
    // Limit to first 2000 chars to avoid token bloat
    return content.substring(0, 2000);
  } catch {
    return '';
  }
}

function limitText(text: string, maxLines = 80): string {
  const lines = text.split('\n');
  if (lines.length <= maxLines) return text;
  return lines.slice(0, maxLines).join('\n') + '\n... (truncated)';
}

export async function getRepositoryContext(): Promise<RepositoryContext> {
  const projectRoot = process.cwd();

  // Read CLAUDE.md for architecture
  const claudeMd = await readFileIfExists(join(projectRoot, 'CLAUDE.md'));

  // Read package.json for tech stack
  const packageJsonContent = await readFileIfExists(
    join(projectRoot, 'package.json')
  );
  const packageJson = packageJsonContent ? JSON.parse(packageJsonContent) : {};

  // Generate file tree (src + models)
  const srcTree = await getFileTree(join(projectRoot, 'src'), 'src/', 2);
  const modelsTree = await getFileTree(
    join(projectRoot, 'models'),
    'models/',
    1
  );
  const fileTree = limitText(`${srcTree}\n${modelsTree}`.trim(), 60);

  // Read some key files for context
  const keyFiles: { [key: string]: string } = {};

  const keyFilePaths = [
    'tsconfig.json',
    'next.config.ts',
    'postcss.config.mjs',
  ];

  for (const filePath of keyFilePaths) {
    const fullPath = join(projectRoot, filePath);
    const content = await readFileIfExists(fullPath);
    if (content) {
      keyFiles[filePath] = content.substring(0, 200);
    }
  }

  // Extract tech stack from CLAUDE.md
  const techStackMatch = claudeMd.match(/Tech Stack[:\s]*([^#]*?)(?:#|$)/i);
  const techStack = techStackMatch
    ? `${packageJson.dependencies ? Object.keys(packageJson.dependencies).slice(0, 10).join(', ') : 'Next.js 15, React, TypeScript'}`
    : '';

  return {
    description:
      'Full-stack Next.js 15 marketplace application using App Router',
    techStack: `Next.js 15, React, TypeScript, Tailwind CSS 4, Sequelize ORM, Neon PostgreSQL, JWT Auth, Ollama AI`,
    architecture: limitText(
      claudeMd || 'Full-stack App Router-based Next.js application',
      80
    ),
    fileTree,
    keyFiles,
  };
}

function keyFilesSummary(keyFiles: { [key: string]: string }): string {
  const keys = Object.keys(keyFiles);
  if (keys.length === 0) {
    return '- None available';
  }
  return keys.map((path) => `- ${path}`).join('\n');
}

export function formatContextForPrompt(
  context: RepositoryContext,
  options: { forImplementation?: boolean } = {}
): string {
  const fileTree = options.forImplementation
    ? limitText(context.fileTree, 40)
    : context.fileTree;

  return `
## Repository Context

**Description**: ${context.description}

**Tech Stack**: ${context.techStack}

${options.forImplementation ? '' : `**Architecture Overview**:\n${context.architecture}\n\n`}
**Project File Structure**:
\`\`\`
${fileTree}
\`\`\`

**Key Files**:
${keyFilesSummary(context.keyFiles)}
`;
}
