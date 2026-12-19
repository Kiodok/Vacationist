import { createClient } from 'jsr:@supabase/supabase-js@2';

// Stage-2 email notification for the Vacationist Public Roadmap:
// Sends the requester a direct link (https://web.vacationist.app/roadmap/feature/<id>)
// once their feature request has been approved/added to the public board.
//
// verify_jwt = false because this function supports BOTH:
//   1. Admin web UI calls carrying a Supabase user JWT for tdkiodok@gmail.com
//      (verified email, non-anonymous).
//   2. CLI / agent-skill calls carrying the project's secret/service-role key.

const RESEND_API_URL = 'https://api.resend.com/emails';
const ROADMAP_FROM_ADDRESS = 'Vacationist Roadmap <roadmap@vacationist.app>';
const ADMIN_EMAIL = 'tdkiodok@gmail.com';
const ROADMAP_FEATURE_BASE_URL = 'https://web.vacationist.app/roadmap/feature';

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
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getAllowedSecretKeys(): string[] {
  const keys: string[] = [];
  const raw = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, string | undefined>;
      if (parsed.default) keys.push(parsed.default);
    } catch {
      // ignore malformed JSON
    }
  }
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (legacy && !keys.includes(legacy)) keys.push(legacy);
  return keys;
}

const secretKeys = getAllowedSecretKeys();

const supabase = createClient(
  SUPABASE_URL,
  secretKeys[0]!,
  { auth: { persistSession: false } },
);

function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) diff |= ab[i] ^ bb[i];
  return diff === 0;
}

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

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

async function authorizeRequest(req: Request): Promise<'ok' | 'missing' | 'forbidden'> {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return 'missing';
  const token = authHeader.slice(7).trim();
  if (!token) return 'missing';

  for (const key of secretKeys) {
    if (constantTimeEqual(token, key)) return 'ok';
  }

  const { data: { user }, error } = await supabase.auth.getUser(token);
  if (error || !user) return 'forbidden';

  const isConfirmedAdmin =
    !user.is_anonymous &&
    Boolean(user.email_confirmed_at) &&
    typeof user.email === 'string' &&
    user.email.toLowerCase() === ADMIN_EMAIL;

  return isConfirmedAdmin ? 'ok' : 'forbidden';
}

interface FeatureRow {
  id: string;
  title: string;
  description: string;
  title_de: string | null;
  description_de: string | null;
  status: string;
  target_version: string | null;
}

function buildRequesterEmail(feature: FeatureRow, featureUrl: string, locale: 'en' | 'de'): {
  subject: string;
  html: string;
} {
  const rawTitle = locale === 'de' && feature.title_de?.trim() ? feature.title_de : feature.title;
  const safeSubjectTitle = rawTitle.replace(/[\r\n]+/g, ' ').trim();
  const safeTitle = escapeHtml(safeSubjectTitle);
  const safeUrl = escapeHtml(featureUrl);
  const safeVersion = feature.target_version ? escapeHtml(feature.target_version) : null;

  if (locale === 'de') {
    const versionBlock = safeVersion
      ? `<p style="margin: 0 0 16px; color: #374151;"><strong>Geplant für Version:</strong> ${safeVersion}</p>`
      : '';
    return {
      subject: `Deine Idee ist auf der Vacationist-Roadmap: ${safeSubjectTitle}`,
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #1f2937; max-width: 600px; margin: 0 auto; line-height: 1.6;">
          <h2 style="margin: 0 0 12px; color: #111827;">Danke für deine Idee!</h2>
          <p style="margin: 0 0 14px; color: #374151;">
            Dein Vorschlag steht jetzt auf der öffentlichen Vacationist-Roadmap:
          </p>
          <p style="margin: 0 0 12px; font-size: 18px; font-weight: 700; color: #111827;">${safeTitle}</p>
          ${versionBlock}
          <p style="margin: 20px 0;">
            <a href="${safeUrl}" style="display: inline-block; background: #6C63FF; color: #ffffff; text-decoration: none; font-weight: 600; padding: 12px 20px; border-radius: 10px;">
              Feature auf der Roadmap ansehen
            </a>
          </p>
          <p style="margin: 16px 0 0; font-size: 14px; color: #4b5563;">
            Du kannst dort für das Feature abstimmen und den Link gern an Freunde oder Mitreisende weiterleiten:
            <br />
            <a href="${safeUrl}" style="color: #6C63FF;">${safeUrl}</a>
          </p>
          <p style="margin: 24px 0 0; font-size: 13px; color: #6b7280;">Viele Grüße<br />Gary von Vacationist</p>
        </div>
      `,
    };
  }

  const versionBlock = safeVersion
    ? `<p style="margin: 0 0 16px; color: #374151;"><strong>Target version:</strong> ${safeVersion}</p>`
    : '';
  return {
    subject: `Your idea is on the Vacationist roadmap: ${safeSubjectTitle}`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #1f2937; max-width: 600px; margin: 0 auto; line-height: 1.6;">
        <h2 style="margin: 0 0 12px; color: #111827;">Thanks for sharing your idea!</h2>
        <p style="margin: 0 0 14px; color: #374151;">
          Your suggestion is now live on the public Vacationist roadmap:
        </p>
        <p style="margin: 0 0 12px; font-size: 18px; font-weight: 700; color: #111827;">${safeTitle}</p>
        ${versionBlock}
        <p style="margin: 20px 0;">
          <a href="${safeUrl}" style="display: inline-block; background: #6C63FF; color: #ffffff; text-decoration: none; font-weight: 600; padding: 12px 20px; border-radius: 10px;">
            View on the Roadmap
          </a>
        </p>
        <p style="margin: 16px 0 0; font-size: 14px; color: #4b5563;">
          Feel free to upvote it and share the link with friends or fellow travelers:
          <br />
          <a href="${safeUrl}" style="color: #6C63FF;">${safeUrl}</a>
        </p>
        <p style="margin: 24px 0 0; font-size: 13px; color: #6b7280;">Best,<br />Gary from Vacationist</p>
      </div>
    `,
  };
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

  const authStatus = await authorizeRequest(req);
  if (authStatus === 'missing') {
    return jsonResponse({ error: 'unauthorized' }, 401, origin);
  }
  if (authStatus === 'forbidden') {
    return jsonResponse({ error: 'forbidden' }, 403, origin);
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return jsonResponse({ error: 'invalid_body' }, 400, origin);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: 'invalid_json' }, 400, origin);
  }

  const featureId = typeof body.feature_id === 'string' ? body.feature_id.trim() : '';
  const requesterEmail = typeof body.requester_email === 'string' ? body.requester_email.trim().toLowerCase() : '';
  const locale: 'en' | 'de' = body.locale === 'de' ? 'de' : 'en';
  const requestId = typeof body.request_id === 'string' ? body.request_id.trim() : '';

  if (!UUID_REGEX.test(featureId)) {
    return jsonResponse({ error: 'invalid_feature_id' }, 400, origin);
  }
  if (!requesterEmail || requesterEmail.length > 254 || !EMAIL_REGEX.test(requesterEmail)) {
    return jsonResponse({ error: 'invalid_email' }, 400, origin);
  }
  if (requestId && !UUID_REGEX.test(requestId)) {
    return jsonResponse({ error: 'invalid_request_id' }, 400, origin);
  }

  const { data: feature, error: featureErr } = await supabase
    .from('roadmap_features')
    .select('id, title, description, title_de, description_de, status, target_version')
    .eq('id', featureId)
    .maybeSingle();

  if (featureErr) {
    console.error('notify-roadmap-requester: feature lookup failed', featureErr.message);
    return jsonResponse({ error: 'internal_error' }, 500, origin);
  }
  if (!feature) {
    return jsonResponse({ error: 'feature_not_found' }, 404, origin);
  }

  if (requestId) {
    const { error: updateErr } = await supabase
      .from('roadmap_feature_requests')
      .update({
        status: 'approved',
        promoted_feature_id: feature.id,
      })
      .eq('id', requestId);
    if (updateErr) {
      console.error('notify-roadmap-requester: request status update failed', updateErr.message);
    }
  }

  const apiKey = Deno.env.get('RESEND_API_KEY');
  if (!apiKey) {
    console.error('notify-roadmap-requester: RESEND_API_KEY missing');
    return jsonResponse({ error: 'email_not_configured' }, 500, origin);
  }

  const featureUrl = `${ROADMAP_FEATURE_BASE_URL}/${feature.id}`;
  const { subject, html } = buildRequesterEmail(feature as FeatureRow, featureUrl, locale);

  try {
    const res = await fetch(RESEND_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: ROADMAP_FROM_ADDRESS,
        to: [requesterEmail],
        subject,
        html,
      }),
    });
    if (!res.ok) {
      console.error('notify-roadmap-requester: Resend failed', res.status, await res.text());
      return jsonResponse({ error: 'email_send_failed' }, 502, origin);
    }
  } catch (err) {
    console.error('notify-roadmap-requester: Resend threw', err);
    return jsonResponse({ error: 'email_send_failed' }, 502, origin);
  }

  return jsonResponse({ sent: true, feature_url: featureUrl }, 200, origin);
});
