#!/usr/bin/env node
/**
 * Vacationist Public Roadmap admin CLI helper.
 *
 * Uses SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from .env.production by default
 * (or .env.dev when --env=dev is passed, or explicit process.env overrides).
 * Never prints secret keys.
 *
 * Examples:
 *   npm run roadmap -- list
 *   npm run roadmap -- list --status=planned --version=1.43.1
 *   npm run roadmap -- list --missing-de
 *   npm run roadmap -- get <feature-id>
 *   npm run roadmap -- add --title "PDF export" --description "Export trip itinerary" --title-de "PDF-Export" --description-de "Reiseplan exportieren" --status=planned --version=1.43.1
 *   npm run roadmap -- add --title "PDF export" --description "..." --title-de "..." --description-de "..." --notify-email=user@example.com --locale=de --request-id=<uuid>
 *   npm run roadmap -- update <id> --version=1.44.0 --status=in_progress --title-de "..." --description-de "..."
 *   npm run roadmap -- move <id> shipped --version=1.43.1
 *   npm run roadmap -- delete <id>
 *   npm run roadmap -- requests --status=pending
 *   npm run roadmap -- reject-request <request-id>
 */

import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ROADMAP_FEATURE_BASE_URL = 'https://web.vacationist.app/roadmap/feature';
const VALID_STATUSES = new Set(['idea', 'planned', 'in_progress', 'shipped']);
const VALID_REQ_STATUSES = new Set(['pending', 'approved', 'rejected', 'all']);

function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const eqIdx = token.indexOf('=');
      if (eqIdx >= 0) {
        flags[token.slice(2, eqIdx)] = token.slice(eqIdx + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith('--')) {
          flags[key] = next;
          i += 1;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positionals.push(token);
    }
  }
  return { positionals, flags };
}

function loadEnvFile(filePath) {
  if (!existsSync(filePath)) return {};
  const out = {};
  const lines = readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

function resolveConfig(envFlag) {
  const envFileName = envFlag === 'dev' ? '.env.dev' : '.env.production';
  const fileVars = loadEnvFile(join(ROOT, envFileName));
  const url = (process.env.SUPABASE_URL || fileVars.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || fileVars.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!url || !key) {
    throw new Error(
      `Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY. Configure ${envFileName} (see .env.production.example) or pass them as environment variables.`,
    );
  }
  return { url, key };
}

async function restRequest(cfg, path, options = {}) {
  const res = await fetch(`${cfg.url}/rest/v1/${path}`, {
    method: options.method || 'GET',
    headers: {
      apikey: cfg.key,
      Authorization: `Bearer ${cfg.key}`,
      'Content-Type': 'application/json',
      ...(options.prefer ? { Prefer: options.prefer } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase REST ${res.status}: ${text}`);
  }
  if (res.status === 204) return null;
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

async function invokeNotifyRequester(cfg, payload) {
  const res = await fetch(`${cfg.url}/functions/v1/notify-roadmap-requester`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`notify-roadmap-requester ${res.status}: ${text}`);
  }
  return text ? JSON.parse(text) : { sent: true };
}

function sanitizeSingleLine(value) {
  return value.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function sanitizeOptionalSingleLine(value) {
  if (typeof value !== 'string') return null;
  const cleaned = sanitizeSingleLine(value);
  return cleaned.length > 0 ? cleaned : null;
}

function sanitizeOptionalMultiline(value) {
  if (typeof value !== 'string') return null;
  const cleaned = value.trim();
  return cleaned.length > 0 ? cleaned : null;
}

function formatFeature(f) {
  const ver = f.target_version ? ` [v${f.target_version}]` : '';
  const missingDe = !f.title_de || !f.description_de ? ' [missing DE]' : '';
  return [
    `${f.id} | ${f.status.padEnd(11)} | ${String(f.upvote_count ?? 0).padStart(3)} votes${ver}${missingDe} | ${f.title}`,
    `  URL: ${ROADMAP_FEATURE_BASE_URL}/${f.id}`,
  ].join('\n');
}

function printUsage() {
  console.log(`Usage: npm run roadmap -- <command> [options]

Global flag:
  --env=prod|dev   Env file to load (.env.production default, .env.dev for dev)
  --json           Print raw JSON output where supported

Commands:
  list [--status=idea|planned|in_progress|shipped] [--version=1.43.1] [--missing-de]
  get <id>
  add --title "..." --description "..." [--title-de "..."] [--description-de "..."]
      [--status=idea] [--version=1.43.1] [--sort=0]
      [--notify-email=user@example.com] [--locale=de|en] [--request-id=<uuid>]
  update <id> [--title "..."] [--description "..."] [--title-de "..."] [--description-de "..."]
      [--clear-title-de] [--clear-description-de] [--status=...] [--version=...] [--clear-version] [--sort=0]
  move <id> <idea|planned|in_progress|shipped> [--version=...]
  delete <id>
  requests [--status=pending|approved|rejected|all]
  reject-request <request-id>`);
}

async function main() {
  const { positionals, flags } = parseArgs(process.argv.slice(2));
  const cmd = positionals[0];
  if (!cmd || cmd === 'help' || flags.help) {
    printUsage();
    return;
  }

  const cfg = resolveConfig(flags.env);

  if (cmd === 'list') {
    const params = ['select=*', 'order=status.asc,sort_order.asc,upvote_count.desc,created_at.desc'];
    if (flags.status && flags.status !== 'all') {
      if (!VALID_STATUSES.has(flags.status)) throw new Error(`Invalid status: ${flags.status}`);
      params.push(`status=eq.${encodeURIComponent(flags.status)}`);
    }
    if (flags.version) {
      params.push(`target_version=eq.${encodeURIComponent(String(flags.version))}`);
    }
    if (flags['missing-de']) {
      params.push('or=(title_de.is.null,description_de.is.null)');
    }
    const rows = await restRequest(cfg, `roadmap_features?${params.join('&')}`);
    if (flags.json) {
      console.log(JSON.stringify(rows, null, 2));
      return;
    }
    if (!rows.length) {
      console.log('No roadmap features found.');
      return;
    }
    for (const f of rows) console.log(formatFeature(f));
    return;
  }

  if (cmd === 'get') {
    const id = positionals[1];
    if (!id) throw new Error('Usage: get <id>');
    const rows = await restRequest(cfg, `roadmap_features?id=eq.${encodeURIComponent(id)}&select=*`);
    if (!rows.length) {
      console.error(`Feature not found: ${id}`);
      process.exitCode = 1;
      return;
    }
    const f = rows[0];
    if (flags.json) {
      console.log(JSON.stringify(f, null, 2));
      return;
    }
    console.log(formatFeature(f));
    console.log(`  Sort order: ${f.sort_order}`);
    console.log(`  Title (EN): ${f.title}`);
    console.log(`  Description (EN):\n    ${f.description.replace(/\r?\n/g, '\n    ')}`);
    console.log(`  Title (DE): ${f.title_de ?? '(not set)'}`);
    console.log(`  Description (DE):\n    ${f.description_de ? f.description_de.replace(/\r?\n/g, '\n    ') : '(not set)'}`);
    return;
  }

  if (cmd === 'add') {
    const title = typeof flags.title === 'string' ? sanitizeSingleLine(flags.title) : '';
    const description = typeof flags.description === 'string' ? flags.description.trim() : '';
    const titleDe = sanitizeOptionalSingleLine(flags['title-de']);
    const descriptionDe = sanitizeOptionalMultiline(flags['description-de']);
    const status = typeof flags.status === 'string' ? flags.status.trim() : 'idea';
    const rawVersion = typeof flags.version === 'string' ? flags.version.trim().replace(/^v/i, '').trim() : '';
    const targetVersion = rawVersion || null;
    const sortOrder = flags.sort !== undefined ? Number.parseInt(String(flags.sort), 10) : 0;
    const notifyEmail = typeof flags['notify-email'] === 'string' ? flags['notify-email'].trim().toLowerCase() : '';
    const locale = flags.locale === 'de' ? 'de' : 'en';
    const requestId = typeof flags['request-id'] === 'string' ? flags['request-id'].trim() : '';

    if (!title) throw new Error('Missing --title');
    if (!description) throw new Error('Missing --description');
    if (!VALID_STATUSES.has(status)) throw new Error(`Invalid --status: ${status}`);

    const insertedRows = await restRequest(cfg, 'roadmap_features', {
      method: 'POST',
      prefer: 'return=representation',
      body: {
        title,
        description,
        title_de: titleDe,
        description_de: descriptionDe,
        status,
        target_version: targetVersion,
        sort_order: Number.isFinite(sortOrder) ? sortOrder : 0,
      },
    });
    const feature = insertedRows[0];
    const featureUrl = `${ROADMAP_FEATURE_BASE_URL}/${feature.id}`;

    let emailResult = null;
    let emailError = null;
    if (notifyEmail) {
      try {
        emailResult = await invokeNotifyRequester(cfg, {
          feature_id: feature.id,
          requester_email: notifyEmail,
          locale,
          ...(requestId ? { request_id: requestId } : {}),
        });
      } catch (err) {
        emailError = err instanceof Error ? err.message : String(err);
        if (requestId) {
          await restRequest(cfg, `roadmap_feature_requests?id=eq.${encodeURIComponent(requestId)}`, {
            method: 'PATCH',
            prefer: 'return=minimal',
            body: { status: 'approved', promoted_feature_id: feature.id },
          }).catch(() => {});
        }
        process.exitCode = 1;
      }
    } else if (requestId) {
      await restRequest(cfg, `roadmap_feature_requests?id=eq.${encodeURIComponent(requestId)}`, {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: { status: 'approved', promoted_feature_id: feature.id },
      });
    }

    if (flags.json) {
      console.log(JSON.stringify({ feature, url: featureUrl, email_result: emailResult, email_error: emailError }, null, 2));
      return;
    }
    console.log(`Created feature: ${feature.id}`);
    console.log(`URL: ${featureUrl}`);
    if (!titleDe || !descriptionDe) {
      console.log('Note: created without full German translation (--title-de / --description-de).');
    }
    if (emailError) {
      console.error(`Requester email to ${notifyEmail} (${locale}) FAILED: ${emailError}`);
    } else if (notifyEmail) {
      console.log(`Requester email sent to ${notifyEmail} (${locale}): ${emailResult?.sent ? 'yes' : 'unknown'}`);
    }
    return;
  }

  if (cmd === 'update') {
    const id = positionals[1];
    if (!id) throw new Error('Usage: update <id> [fields]');
    const patch = {};
    if (typeof flags.title === 'string') {
      patch.title = sanitizeSingleLine(flags.title);
    }
    if (typeof flags.description === 'string') patch.description = flags.description.trim();
    if (flags['clear-title-de']) {
      patch.title_de = null;
    } else if (typeof flags['title-de'] === 'string') {
      patch.title_de = sanitizeOptionalSingleLine(flags['title-de']);
    }
    if (flags['clear-description-de']) {
      patch.description_de = null;
    } else if (typeof flags['description-de'] === 'string') {
      patch.description_de = sanitizeOptionalMultiline(flags['description-de']);
    }
    if (typeof flags.status === 'string') {
      if (!VALID_STATUSES.has(flags.status)) throw new Error(`Invalid status: ${flags.status}`);
      patch.status = flags.status;
    }
    if (flags['clear-version']) {
      patch.target_version = null;
    } else if (typeof flags.version === 'string') {
      patch.target_version = flags.version.trim().replace(/^v/i, '').trim() || null;
    }
    if (flags.sort !== undefined) {
      const n = Number.parseInt(String(flags.sort), 10);
      if (!Number.isFinite(n)) throw new Error(`Invalid --sort: ${flags.sort}`);
      patch.sort_order = n;
    }
    if (Object.keys(patch).length === 0) throw new Error('No fields provided to update.');

    const rows = await restRequest(cfg, `roadmap_features?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      prefer: 'return=representation',
      body: patch,
    });
    if (!rows.length) throw new Error(`Feature not found: ${id}`);
    if (flags.json) {
      console.log(JSON.stringify(rows[0], null, 2));
      return;
    }
    console.log(`Updated:\n${formatFeature(rows[0])}`);
    return;
  }

  if (cmd === 'move') {
    const id = positionals[1];
    const nextStatus = positionals[2];
    if (!id || !nextStatus || !VALID_STATUSES.has(nextStatus)) {
      throw new Error('Usage: move <id> <idea|planned|in_progress|shipped> [--version=...]');
    }
    const patch = { status: nextStatus };
    if (typeof flags.version === 'string') {
      patch.target_version = flags.version.trim().replace(/^v/i, '').trim() || null;
    }

    const rows = await restRequest(cfg, `roadmap_features?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      prefer: 'return=representation',
      body: patch,
    });
    if (!rows.length) throw new Error(`Feature not found: ${id}`);
    console.log(`Moved:\n${formatFeature(rows[0])}`);
    return;
  }

  if (cmd === 'delete') {
    const id = positionals[1];
    if (!id) throw new Error('Usage: delete <id>');
    const rows = await restRequest(cfg, `roadmap_features?id=eq.${encodeURIComponent(id)}`, {
      method: 'DELETE',
      prefer: 'return=representation',
    });
    if (!rows || !rows.length) throw new Error(`Feature not found: ${id}`);
    console.log(`Deleted feature ${id}`);
    return;
  }

  if (cmd === 'requests') {
    const status = typeof flags.status === 'string' ? flags.status : 'pending';
    if (!VALID_REQ_STATUSES.has(status)) throw new Error(`Invalid request status: ${status}`);
    const params = ['select=*', 'order=created_at.desc'];
    if (status !== 'all') params.push(`status=eq.${encodeURIComponent(status)}`);
    const rows = await restRequest(cfg, `roadmap_feature_requests?${params.join('&')}`);
    if (flags.json) {
      console.log(JSON.stringify(rows, null, 2));
      return;
    }
    if (!rows.length) {
      console.log(`No ${status} feature requests.`);
      return;
    }
    for (const r of rows) {
      console.log(`${r.id} | ${r.status.padEnd(8)} | ${r.locale} | ${r.requester_email ?? '(no email)'} | ${r.title}`);
      console.log(`  ${r.description.replace(/\r?\n/g, ' ')}`);
    }
    return;
  }

  if (cmd === 'reject-request') {
    const requestId = positionals[1];
    if (!requestId) throw new Error('Usage: reject-request <request-id>');
    const rows = await restRequest(cfg, `roadmap_feature_requests?id=eq.${encodeURIComponent(requestId)}`, {
      method: 'PATCH',
      prefer: 'return=representation',
      body: { status: 'rejected' },
    });
    if (!rows || !rows.length) throw new Error(`Feature request not found: ${requestId}`);
    console.log(`Dismissed request ${requestId}`);
    return;
  }

  throw new Error(`Unknown command: ${cmd}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
