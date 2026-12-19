import { createClient } from 'jsr:@supabase/supabase-js@2';

// Browser-facing Edge Function for toggling roadmap upvotes on web.vacationist.app/roadmap.
// Authenticated callers vote under `u:<user.id>`; signed-out callers vote under
// `v:<client_voter_id>` paired with a daily-rotating IP hash enforced server-side in
// public.toggle_roadmap_upvote_v2 so rotating random UUIDs cannot bypass rate limits.

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const IS_DEV_PROJECT = SUPABASE_URL.includes('aejywkbkcwyanhyzhrle');

const ALLOWED_ORIGINS = new Set([
  'https://web.vacationist.app',
  'https://vacationist.app',
  ...(IS_DEV_PROJECT
    ? [
        'http://localhost:3000',
        'http://localhost:3001',
        'http://localhost:8081',
        'http://127.0.0.1:8081',
      ]
    : []),
]);

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 4_096;

function getSecretKey(): string {
  const raw = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, string | undefined>;
      if (parsed.default) return parsed.default;
    } catch {
      // fall through to SUPABASE_SERVICE_ROLE_KEY
    }
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
}

const supabase = createClient(
  SUPABASE_URL,
  getSecretKey(),
  { auth: { persistSession: false } },
);

function corsHeaders(origin: string | null): HeadersInit {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    Vary: 'Origin',
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function jsonResponse(body: unknown, status: number, origin: string | null): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders(origin),
    },
  });
}

function extractClientIp(req: Request): string {
  const cfIp = req.headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  const fwd = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (fwd) return fwd;
  return 'unknown';
}

async function computeIpHash(req: Request): Promise<string> {
  const ip = extractClientIp(req);
  const salt = Deno.env.get('ANALYTICS_VISITOR_HASH_SALT') ?? 'dev-salt';
  const today = new Date().toISOString().split('T')[0];
  const input = `${ip}|${salt}|${today}`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('Origin');

  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return new Response('Forbidden', { status: 403 });
  }

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'method_not_allowed' }, 405, origin);
  }

  let rawText: string;
  try {
    rawText = await req.text();
  } catch {
    return jsonResponse({ error: 'invalid_body' }, 400, origin);
  }

  if (new TextEncoder().encode(rawText).length > MAX_BODY_BYTES) {
    return jsonResponse({ error: 'payload_too_large' }, 413, origin);
  }

  let body: Record<string, unknown>;
  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return jsonResponse({ error: 'invalid_body' }, 400, origin);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: 'invalid_json' }, 400, origin);
  }

  const featureId = typeof body.feature_id === 'string' ? body.feature_id.trim() : '';
  const clientVoterId = typeof body.client_voter_id === 'string' ? body.client_voter_id.trim() : '';

  if (!UUID_REGEX.test(featureId)) {
    return jsonResponse({ error: 'invalid_feature_id' }, 400, origin);
  }

  let voterKey: string | null = null;
  let isAuthenticated = false;
  let ipHash: string | null = null;

  const authHeader = req.headers.get('Authorization');
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const { data: { user }, error: authErr } = await supabase.auth.getUser(token);
      if (!authErr && user) {
        voterKey = `u:${user.id}`;
        isAuthenticated = true;
      }
    }
  }

  if (!voterKey) {
    if (!UUID_REGEX.test(clientVoterId)) {
      return jsonResponse({ error: 'invalid_voter_id' }, 400, origin);
    }
    voterKey = `v:${clientVoterId.toLowerCase()}`;
    ipHash = await computeIpHash(req);
  }

  const { data, error } = await supabase.rpc('toggle_roadmap_upvote_v2', {
    p_feature_id: featureId,
    p_voter_key: voterKey,
    p_ip_hash: ipHash,
    p_is_authenticated: isAuthenticated,
  });

  if (error) {
    const msg = error.message ?? '';
    if (msg.includes('rate_limited')) {
      return jsonResponse({ error: 'rate_limited' }, 429, origin);
    }
    if (msg.includes('feature_not_found')) {
      return jsonResponse({ error: 'feature_not_found' }, 404, origin);
    }
    if (msg.includes('invalid_voter_id') || msg.includes('invalid_ip_hash')) {
      return jsonResponse({ error: 'invalid_voter_id' }, 400, origin);
    }
    console.error('toggle-roadmap-upvote: rpc failed', msg);
    return jsonResponse({ error: 'internal_error' }, 500, origin);
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    console.error('toggle-roadmap-upvote: rpc returned no row');
    return jsonResponse({ error: 'internal_error' }, 500, origin);
  }

  return jsonResponse(
    {
      upvoted: Boolean(row.upvoted),
      upvote_count: Number(row.upvote_count ?? 0),
    },
    200,
    origin,
  );
});
