import { createClient } from 'jsr:@supabase/supabase-js@2';
import { corsHeaders, handleCorsPreflight, isOriginAllowed } from '../_shared/cors.ts';
import {
  extractClientIp,
  getServiceRoleKey,
  getSupabaseUrl,
  getVisitorHashSalt,
  readBoundedText,
} from '../_shared/env.ts';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 4_096;

const supabase = createClient(
  getSupabaseUrl(),
  getServiceRoleKey(),
  { auth: { persistSession: false } },
);

function jsonResponse(body: unknown, status: number, req: Request): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders(req),
    },
  });
}

async function computeIpHash(req: Request, salt: string): Promise<string> {
  const ip = extractClientIp(req);
  const today = new Date().toISOString().split('T')[0];
  const input = `${ip}|${salt}|${today}`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

Deno.serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  if (!isOriginAllowed(req.headers.get('Origin'))) {
    return new Response('Forbidden', { status: 403, headers: corsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'method_not_allowed' }, 405, req);
  }

  const bodyResult = await readBoundedText(req, MAX_BODY_BYTES);
  if (!bodyResult.ok) {
    return jsonResponse(
      { error: bodyResult.reason === 'too_large' ? 'payload_too_large' : 'invalid_body' },
      bodyResult.reason === 'too_large' ? 413 : 400,
      req,
    );
  }

  let body: Record<string, unknown>;
  try {
    const parsed = JSON.parse(bodyResult.text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return jsonResponse({ error: 'invalid_body' }, 400, req);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: 'invalid_json' }, 400, req);
  }

  const featureId = typeof body.feature_id === 'string' ? body.feature_id.trim() : '';
  const clientVoterId = typeof body.client_voter_id === 'string' ? body.client_voter_id.trim() : '';

  if (!UUID_REGEX.test(featureId)) {
    return jsonResponse({ error: 'invalid_feature_id' }, 400, req);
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
        // Only non-anonymous accounts bypass anonymous per-(feature, IP) stuffing limits.
        isAuthenticated = !user.is_anonymous;
      }
    }
  }

  if (!isAuthenticated) {
    const salt = getVisitorHashSalt();
    if (!salt) {
      console.error('toggle-roadmap-upvote: ANALYTICS_VISITOR_HASH_SALT missing in production');
      return jsonResponse({ error: 'internal_error' }, 500, req);
    }
    ipHash = await computeIpHash(req, salt);
  }

  if (!voterKey) {
    if (!UUID_REGEX.test(clientVoterId)) {
      return jsonResponse({ error: 'invalid_voter_id' }, 400, req);
    }
    voterKey = `v:${clientVoterId.toLowerCase()}`;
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
      return jsonResponse({ error: 'rate_limited' }, 429, req);
    }
    if (msg.includes('feature_not_found')) {
      return jsonResponse({ error: 'feature_not_found' }, 404, req);
    }
    if (msg.includes('invalid_voter_id') || msg.includes('invalid_ip_hash')) {
      return jsonResponse({ error: 'invalid_voter_id' }, 400, req);
    }
    console.error('toggle-roadmap-upvote: rpc failed', msg);
    return jsonResponse({ error: 'internal_error' }, 500, req);
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    console.error('toggle-roadmap-upvote: rpc returned no row');
    return jsonResponse({ error: 'internal_error' }, 500, req);
  }

  return jsonResponse(
    {
      upvoted: Boolean(row.upvoted),
      upvote_count: Number(row.upvote_count ?? 0),
    },
    200,
    req,
  );
});
