import { createClient } from 'jsr:@supabase/supabase-js@2';
import { constantTimeEqual } from '../_shared/constantTimeEqual.ts';
import { corsHeaders, handleCorsPreflight, isOriginAllowed } from '../_shared/cors.ts';
import { getAllowedSecretKeys, getSupabaseUrl, readBoundedText } from '../_shared/env.ts';

const RESEND_API_URL = 'https://api.resend.com/emails';
const ROADMAP_FROM_ADDRESS = 'Vacationist Roadmap <roadmap@vacationist.app>';
const ADMIN_EMAIL = 'tdkiodok@gmail.com';
const ROADMAP_FEATURE_BASE_URL = 'https://web.vacationist.app/roadmap/feature';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_BODY_BYTES = 4_096;

const secretKeys = getAllowedSecretKeys();
const supabase = createClient(
  getSupabaseUrl(),
  secretKeys[0]!,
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
    if (await constantTimeEqual(token, key)) return 'ok';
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
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  if (!isOriginAllowed(req.headers.get('Origin'))) {
    return new Response('Forbidden', { status: 403, headers: corsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'method_not_allowed' }, 405, req);
  }

  const authStatus = await authorizeRequest(req);
  if (authStatus === 'missing') {
    return jsonResponse({ error: 'unauthorized' }, 401, req);
  }
  if (authStatus === 'forbidden') {
    return jsonResponse({ error: 'forbidden' }, 403, req);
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
  const requesterEmail = typeof body.requester_email === 'string' ? body.requester_email.trim().toLowerCase() : '';
  const locale: 'en' | 'de' = body.locale === 'de' ? 'de' : 'en';
  const requestId = typeof body.request_id === 'string' ? body.request_id.trim() : '';

  if (!UUID_REGEX.test(featureId)) {
    return jsonResponse({ error: 'invalid_feature_id' }, 400, req);
  }
  if (!requesterEmail || requesterEmail.length > 254 || !EMAIL_REGEX.test(requesterEmail)) {
    return jsonResponse({ error: 'invalid_email' }, 400, req);
  }
  if (requestId && !UUID_REGEX.test(requestId)) {
    return jsonResponse({ error: 'invalid_request_id' }, 400, req);
  }

  const apiKey = Deno.env.get('RESEND_API_KEY');
  if (!apiKey) {
    console.error('notify-roadmap-requester: RESEND_API_KEY missing');
    return jsonResponse({ error: 'email_not_configured' }, 500, req);
  }

  const { data: feature, error: featureErr } = await supabase
    .from('roadmap_features')
    .select('id, title, description, title_de, description_de, status, target_version')
    .eq('id', featureId)
    .maybeSingle();

  if (featureErr) {
    console.error('notify-roadmap-requester: feature lookup failed', featureErr.message);
    return jsonResponse({ error: 'internal_error' }, 500, req);
  }
  if (!feature) {
    return jsonResponse({ error: 'feature_not_found' }, 404, req);
  }

  // Prevent duplicate notification emails when a request has already been approved/notified.
  if (requestId) {
    const { data: existingReq, error: reqErr } = await supabase
      .from('roadmap_feature_requests')
      .select('id, status')
      .eq('id', requestId)
      .maybeSingle();
    if (reqErr) {
      console.error('notify-roadmap-requester: request lookup failed', reqErr.message);
      return jsonResponse({ error: 'internal_error' }, 500, req);
    }
    if (!existingReq) {
      return jsonResponse({ error: 'request_not_found' }, 404, req);
    }
    if (existingReq.status === 'approved') {
      return jsonResponse({ error: 'already_notified' }, 409, req);
    }
  }

  const featureUrl = `${ROADMAP_FEATURE_BASE_URL}/${feature.id}`;
  const { subject, html } = buildRequesterEmail(feature as FeatureRow, featureUrl, locale);

  // Send email FIRST before marking the request approved so failed sends remain retryable.
  try {
    const res = await fetch(RESEND_API_URL, {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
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
      return jsonResponse({ error: 'email_send_failed' }, 502, req);
    }
  } catch (err) {
    console.error('notify-roadmap-requester: Resend threw', err);
    return jsonResponse({ error: 'email_send_failed' }, 502, req);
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

  return jsonResponse({ sent: true, feature_url: featureUrl }, 200, req);
});
