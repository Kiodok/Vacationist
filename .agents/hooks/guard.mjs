#!/usr/bin/env node
/**
 * Antigravity PreToolUse guardrail hook for Vacationist.
 * Enforces:
 *   1. Migration Immutability (block edits to git-tracked supabase/migrations/*.sql)
 *   2. Generated marketing site protection (block hand-edits to generated docs/ files)
 *   3. No docs/GEMINI.md (public GitHub Pages root)
 *   4. No git branch creation (main-only workflow)
 *   5. No supabase config push (overwrites hosted site_url)
 *   6. Explicit Tech Lead confirmation (force_ask) for git commit / git push
 */
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

function emit(payload) {
  process.stdout.write(JSON.stringify(payload));
  process.exit(0);
}

function toRepoRelative(targetPath, cwd) {
  const base = cwd || REPO_ROOT;
  const abs = resolve(base, targetPath);
  return relative(REPO_ROOT, abs).replace(/\\/g, '/');
}

function isGitTracked(relPath) {
  try {
    execFileSync('git', ['ls-files', '--error-unmatch', relPath], {
      cwd: REPO_ROOT,
      stdio: 'ignore',
    });
    return true;
  } catch {
    return false;
  }
}

try {
  const raw = readFileSync(0, 'utf8');
  const input = JSON.parse(raw);
  const toolName = input?.toolCall?.name || '';
  const args = input?.toolCall?.args || {};
  const cwd = input?.cwd || input?.workspacePaths?.[0] || REPO_ROOT;

  if (toolName === 'edit_file' || toolName === 'write_file') {
    const rawPath = args.Path || args.path || '';
    if (!rawPath) emit({ decision: 'allow' });
    const rel = toRepoRelative(rawPath, cwd);

    if (/^supabase\/migrations\/[^/]+\.sql$/i.test(rel)) {
      if (isGitTracked(rel)) {
        emit({
          decision: 'deny',
          reason:
            'Migration Immutability (GEMINI.md): never edit an already-tracked/pushed migration file. Create a new migration file instead.',
        });
      }
      emit({ decision: 'allow' });
    }

    if (/^docs\/GEMINI\.md$/i.test(rel)) {
      emit({
        decision: 'deny',
        reason:
          'Never place GEMINI.md inside docs/ — GitHub Pages serves docs/ publicly. Use marketing/GEMINI.md instead.',
      });
    }

    if (
      /^docs\/(?:vs|alternatives|blog|features|for|use-cases|split-calculator|changelog|de|assets)\//i.test(rel) ||
      /^docs\/(?:sitemap\.xml|llms-full\.txt|index\.md)$/i.test(rel)
    ) {
      emit({
        decision: 'deny',
        reason:
          'Generated marketing site output (marketing/GEMINI.md): edit sources under marketing/site/ or docs/index.html and run npm run build:site instead.',
      });
    }

    emit({ decision: 'allow' });
  }

  if (toolName === 'run_command') {
    const cmd = args.CommandLine || args.commandLine || '';

    if (/\bgit\s+(?:checkout\s+-[bB]|switch\s+-[cC])\b/i.test(cmd)) {
      emit({
        decision: 'deny',
        reason: 'No branches — main only (GEMINI.md). Do all work directly on main.',
      });
    }

    if (/\bsupabase\s+config\s+push\b/i.test(cmd)) {
      emit({
        decision: 'deny',
        reason:
          'Never run supabase config push — it overwrites hosted site_url. Use Management API PATCH /v1/projects/{ref}/config/auth or Dashboard.',
      });
    }

    if (/(?:^|[;&|]\s*|\n\s*)git\s+(?:-[A-Za-z]\s+\S+\s+)*(?:commit|push)\b/i.test(cmd)) {
      emit({
        decision: 'force_ask',
        reason:
          'Commit discipline (GEMINI.md): Tech Lead must explicitly approve commits and pushes to main (auto-deploys production).',
      });
    }

    emit({ decision: 'allow' });
  }

  emit({ decision: 'allow' });
} catch {
  emit({ decision: 'allow' });
}
