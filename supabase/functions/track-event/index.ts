import { createClient } from 'jsr:@supabase/supabase-js@2';
import { corsHeaders, handleCorsPreflight, isOriginAllowed } from '../_shared/cors.ts';
import {
  extractClientIp,
  getServiceRoleKey,
  getSupabaseUrl,
  getVisitorHashSalt,
  readBoundedText,
} from '../_shared/env.ts';

const supabase = createClient(
  getSupabaseUrl(),
  getServiceRoleKey(),
  { auth: { persistSession: false } },
);

const EVENT_NAMES = new Set([
  'page_visit',
  'play_store_click',
  'app_store_click',
  'web_app_click',
  'app_store_interest',
  'sign_up',
  'trip_created',
  'invite_sent',
  'invite_accepted',
  'expense_added',
  'guest_upgrade_prompted',
  'guest_upgrade_succeeded',
]);

const SURFACES = new Set(['marketing', 'web_app', 'native_app']);

const MAX_LEN: Record<string, number> = {
  path: 500,
  rdt_cid: 200,
  utm_source: 200,
  utm_medium: 200,
  utm_campaign: 200,
  utm_content: 200,
  referrer_host: 255,
};

// Reject IPv4 literals and realistic IPv6 literals without false-positiving on timestamps like 12:30:00.
const IP_SHAPED = /(?:\b\d{1,3}\.){3}\d{1,3}\b|(?:[0-9a-f]{1,4}:){3,7}[0-9a-f]{1,4}|(?:[0-9a-f]{1,4}:)*::(?:[0-9a-f]{1,4}:)*[0-9a-f]{1,4}/i;

async function visitorHash(req: Request, salt: string): Promise<string> {
  const ip = extractClientIp(req);
  const ua = req.headers.get('user-agent') ?? 'unknown';
  const today = new Date().toISOString().split('T')[0];
  const input = `${ip}|${ua}|${salt}|${today}`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function clean(value: unknown, field: string): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (IP_SHAPED.test(trimmed)) throw new Error(`rejected: ${field} looks IP-shaped`);
  const max = MAX_LEN[field];
  return max ? trimmed.slice(0, max) : trimmed;
}

Deno.serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req, 'POST, OPTIONS', 'Content-Type');
  if (preflight) return preflight;

  const origin = req.headers.get('Origin');
  const cors = corsHeaders(req, 'POST, OPTIONS', 'Content-Type');

  if (!origin || !isOriginAllowed(origin)) {
    return new Response('Forbidden', { status: 403, headers: cors });
  }
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405, headers: cors });
  }

  const salt = getVisitorHashSalt();
  if (!salt) {
    console.error('[track-event] ANALYTICS_VISITOR_HASH_SALT missing in production');
    return new Response('Internal Server Error', { status: 500, headers: cors });
  }

  const bodyResult = await readBoundedText(req, 4_096);
  if (!bodyResult.ok) {
    return new Response(bodyResult.reason === 'too_large' ? 'Payload Too Large' : 'Bad Request', {
      status: bodyResult.reason === 'too_large' ? 413 : 400,
      headers: cors,
    });
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(bodyResult.text);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return new Response('Bad Request', { status: 400, headers: cors });
    }
  } catch {
    return new Response('Bad Request', { status: 400, headers: cors });
  }

  const eventName = typeof body.event_name === 'string' ? body.event_name : '';
  const surface = typeof body.surface === 'string' ? body.surface : '';
  if (!EVENT_NAMES.has(eventName) || !SURFACES.has(surface)) {
    return new Response('Bad Request', { status: 400, headers: cors });
  }

  let row: Record<string, unknown>;
  try {
    row = {
      event_name: eventName,
      surface,
      path: clean(body.path, 'path'),
      rdt_cid: clean(body.rdt_cid, 'rdt_cid'),
      utm_source: clean(body.utm_source, 'utm_source'),
      utm_medium: clean(body.utm_medium, 'utm_medium'),
      utm_campaign: clean(body.utm_campaign, 'utm_campaign'),
      utm_content: clean(body.utm_content, 'utm_content'),
      referrer_host: clean(body.referrer_host, 'referrer_host'),
      user_agent: (req.headers.get('user-agent') ?? '').slice(0, 500) || null,
      visitor_hash: await visitorHash(req, salt),
    };
  } catch {
    return new Response('Bad Request', { status: 400, headers: cors });
  }

  const { error } = await supabase.from('analytics_events').insert(row);
  if (error) {
    console.error('[track-event] insert failed:', error.message);
    return new Response('Internal Server Error', { status: 500, headers: cors });
  }

  return new Response(null, { status: 204, headers: cors });
});
