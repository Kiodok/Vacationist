import { createClient } from 'jsr:@supabase/supabase-js@2';

// Authenticated browser-facing Edge Function for submitting feature requests from
// web.vacationist.app/roadmap. Only registered (non-anonymous, email-bearing)
// accounts may submit — preventing bot spam and protecting the shared Resend quota.
// Requests are stored privately in public.roadmap_feature_requests and forwarded
// via Resend to meetdeep.de@gmail.com (subject to a global 15/24h circuit breaker
// so Auth Magic Links can never lose quota).

const RESEND_API_URL = 'https://api.resend.com/emails';
const ROADMAP_ADMIN_EMAIL = 'meetdeep.de@gmail.com';
const ROADMAP_FROM_ADDRESS = 'Vacationist Roadmap <roadmap@vacationist.app>';
const ROADMAP_URL = 'https://web.vacationist.app/roadmap';

const MAX_BODY_BYTES = 16_384;
const TITLE_MIN = 1;
const TITLE_MAX = 120;
const DESC_MIN = 1;
const DESC_MAX = 4_000;
const EMAIL_MAX = 254;
const RATE_LIMIT_PER_USER_24H = 3;
const GLOBAL_EMAIL_CAP_24H = 15;

const ALLOWED_ORIGINS = new Set([
  'https://web.vacationist.app',
  'https://vacationist.app',
  'http://localhost:3000',
  'http://localhost:3001',
  'http://localhost:8081',
  'http://127.0.0.1:8081',
]);

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
  Deno.env.get('SUPABASE_URL')!,
  getSecretKey(),
  { auth: { persistSession: false } },
);

function corsHeaders(origin: string | null): HeadersInit {
  const allowed = origin && ALLOWED_ORIGINS.has(origin) ? origin : '';
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    Vary: 'Origin',
  };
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

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

async function visitorHash(req: Request): Promise<string> {
  // IP-only daily hash (user-agent intentionally excluded so header rotation cannot spoof it).
  // Raw IP is never stored.
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  const salt = Deno.env.get('ANALYTICS_VISITOR_HASH_SALT') ?? 'dev-salt';
  const today = new Date().toISOString().split('T')[0];
  const input = `${ip}|${salt}|${today}`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

interface RequestEmailData {
  id: string;
  title: string;
  description: string;
  requesterEmail: string | null;
  submittedByUserId: string;
  locale: 'en' | 'de';
}

function buildAgentPrompt(data: RequestEmailData): string {
  const lines = [
    'Use the new-feature skill to add this feature request to the Vacationist roadmap:',
    `- request_id: ${data.id}`,
    `- title: ${data.title}`,
    `- description: ${data.description.replace(/\r?\n/g, ' ')}`,
    `- requester_email: ${data.requesterEmail ?? 'none'}`,
    `- locale: ${data.locale}`,
    '- status: idea',
    '- target_version: (set version if planned)',
  ];
  return lines.join('\n');
}

async function sendAdminNotificationEmail(data: RequestEmailData): Promise<boolean> {
  const apiKey = Deno.env.get('RESEND_API_KEY');
  if (!apiKey) {
    console.error('submit-feature-request: RESEND_API_KEY missing');
    return false;
  }

  const promptBlock = buildAgentPrompt(data);
  const emailDisplay = data.requesterEmail ? escapeHtml(data.requesterEmail) : 'Not provided';
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #1f2937; max-width: 640px; margin: 0 auto; line-height: 1.55;">
      <h2 style="margin: 0 0 12px; color: #111827;">New Vacationist Feature Request</h2>
      <p style="margin: 0 0 16px; color: #4b5563;">
        This request is stored privately in <code>roadmap_feature_requests</code> and is not visible on the public roadmap board yet.
      </p>
      <table style="width: 100%; border-collapse: collapse; margin: 0 0 16px;">
        <tr>
          <td style="padding: 6px 12px 6px 0; font-weight: 600; vertical-align: top; width: 160px;">Title</td>
          <td style="padding: 6px 0;">${escapeHtml(data.title)}</td>
        </tr>
        <tr>
          <td style="padding: 6px 12px 6px 0; font-weight: 600; vertical-align: top;">Description</td>
          <td style="padding: 6px 0; white-space: pre-wrap;">${escapeHtml(data.description)}</td>
        </tr>
        <tr>
          <td style="padding: 6px 12px 6px 0; font-weight: 600; vertical-align: top;">Requester email</td>
          <td style="padding: 6px 0;">${emailDisplay}</td>
        </tr>
        <tr>
          <td style="padding: 6px 12px 6px 0; font-weight: 600; vertical-align: top;">Submitted by user ID</td>
          <td style="padding: 6px 0;"><code>${escapeHtml(data.submittedByUserId)}</code></td>
        </tr>
        <tr>
          <td style="padding: 6px 12px 6px 0; font-weight: 600; vertical-align: top;">Locale</td>
          <td style="padding: 6px 0;">${escapeHtml(data.locale)}</td>
        </tr>
        <tr>
          <td style="padding: 6px 12px 6px 0; font-weight: 600; vertical-align: top;">Request ID</td>
          <td style="padding: 6px 0;"><code>${escapeHtml(data.id)}</code></td>
        </tr>
      </table>
      <p style="margin: 0 0 12px;">
        <a href="${ROADMAP_URL}" style="color: #6C63FF; font-weight: 600;">Open Roadmap Admin Board</a>
      </p>
      <h3 style="margin: 20px 0 8px; font-size: 14px; color: #111827;">Copy-paste prompt for the <code>new-feature</code> skill</h3>
      <pre style="background: #f3f4f6; border: 1px solid #e5e7eb; border-radius: 8px; padding: 12px; font-size: 12px; white-space: pre-wrap; word-break: break-word;">${escapeHtml(promptBlock)}</pre>
    </div>
  `;

  try {
    const res = await fetch(RESEND_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: ROADMAP_FROM_ADDRESS,
        to: [ROADMAP_ADMIN_EMAIL],
        subject: `[Vacationist Feature Request] ${data.title}`,
        html,
      }),
    });
    if (!res.ok) {
      console.error('submit-feature-request: Resend failed', res.status, await res.text());
      return false;
    }
    return true;
  } catch (err) {
    console.error('submit-feature-request: Resend threw', err);
    return false;
  }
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

  // Require a valid JWT belonging to a registered (non-anonymous, email-bearing) account.
  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return jsonResponse({ error: 'unauthorized' }, 401, origin);
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    return jsonResponse({ error: 'unauthorized' }, 401, origin);
  }

  const { data: { user }, error: authErr } = await supabase.auth.getUser(token);
  if (authErr || !user) {
    return jsonResponse({ error: 'unauthorized' }, 401, origin);
  }
  if (user.is_anonymous || !user.email) {
    return jsonResponse({ error: 'registered_account_required' }, 403, origin);
  }

  let rawText: string;
  try {
    rawText = await req.text();
  } catch {
    return jsonResponse({ error: 'invalid_body' }, 400, origin);
  }

  if (rawText.length > MAX_BODY_BYTES) {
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

  // Honeypot: bots filling hidden `website` get a quiet success without DB/email writes.
  if (typeof body.website === 'string' && body.website.trim().length > 0) {
    return jsonResponse({ ok: true, id: null, email_sent: false }, 200, origin);
  }

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const rawEmail = typeof body.requester_email === 'string' ? body.requester_email.trim().toLowerCase() : '';
  const locale: 'en' | 'de' = body.locale === 'de' ? 'de' : 'en';

  if (title.length < TITLE_MIN || title.length > TITLE_MAX) {
    return jsonResponse({ error: 'invalid_title' }, 400, origin);
  }
  if (description.length < DESC_MIN || description.length > DESC_MAX) {
    return jsonResponse({ error: 'invalid_description' }, 400, origin);
  }
  if (rawEmail.length > 0 && (rawEmail.length > EMAIL_MAX || !EMAIL_REGEX.test(rawEmail))) {
    return jsonResponse({ error: 'invalid_email' }, 400, origin);
  }

  const requesterEmail = rawEmail.length > 0 ? rawEmail : null;
  const hash = await visitorHash(req);
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  // Per-user rate limit: max 3 requests per 24h.
  const { count: userCount, error: countErr } = await supabase
    .from('roadmap_feature_requests')
    .select('id', { count: 'exact', head: true })
    .eq('submitted_by_user_id', user.id)
    .gte('created_at', oneDayAgo);

  if (countErr) {
    console.error('submit-feature-request: rate-limit query failed', countErr.message);
    return jsonResponse({ error: 'internal_error' }, 500, origin);
  }

  if ((userCount ?? 0) >= RATE_LIMIT_PER_USER_24H) {
    return jsonResponse({ error: 'rate_limited' }, 429, origin);
  }

  // Explicitly populate every column (PostgREST bulk-insert safety habit).
  const { data: inserted, error: insertErr } = await supabase
    .from('roadmap_feature_requests')
    .insert({
      title,
      description,
      requester_email: requesterEmail,
      locale,
      visitor_hash: hash,
      submitted_by_user_id: user.id,
      email_sent: false,
      status: 'pending',
      promoted_feature_id: null,
    })
    .select('id')
    .single();

  if (insertErr || !inserted) {
    console.error('submit-feature-request: insert failed', insertErr?.message ?? 'no row');
    return jsonResponse({ error: 'internal_error' }, 500, origin);
  }

  // Global Resend circuit breaker: max 15 roadmap emails / 24h across all users.
  const { count: recentEmails, error: emailCapErr } = await supabase
    .from('roadmap_feature_requests')
    .select('id', { count: 'exact', head: true })
    .eq('email_sent', true)
    .gte('created_at', oneDayAgo);

  let emailSent = false;
  if (emailCapErr) {
    console.error('submit-feature-request: email cap query failed', emailCapErr.message);
  } else if ((recentEmails ?? 0) >= GLOBAL_EMAIL_CAP_24H) {
    console.warn(`submit-feature-request: daily email cap reached (${GLOBAL_EMAIL_CAP_24H}/24h), skipping Resend`);
  } else {
    emailSent = await sendAdminNotificationEmail({
      id: inserted.id as string,
      title,
      description,
      requesterEmail,
      submittedByUserId: user.id,
      locale,
    });
    if (emailSent) {
      const { error: markErr } = await supabase
        .from('roadmap_feature_requests')
        .update({ email_sent: true })
        .eq('id', inserted.id);
      if (markErr) {
        console.error('submit-feature-request: failed to mark email_sent=true', markErr.message);
      }
    }
  }

  return jsonResponse({ id: inserted.id, email_sent: emailSent }, 201, origin);
});
