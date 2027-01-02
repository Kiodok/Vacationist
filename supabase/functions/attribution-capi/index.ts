import { createClient } from 'jsr:@supabase/supabase-js@2';
import { corsHeaders, handleCorsPreflight, isOriginAllowed } from '../_shared/cors.ts';
import { getServiceRoleKey, getSupabaseUrl, readBoundedText } from '../_shared/env.ts';

const supabase = createClient(
  getSupabaseUrl(),
  getServiceRoleKey(),
  { auth: { persistSession: false } },
);

const REDDIT_PIXEL_ID = Deno.env.get('REDDIT_AD_ACCOUNT_ID')!;
const REDDIT_CAPI_ACCESS_TOKEN = Deno.env.get('REDDIT_CAPI_ACCESS_TOKEN')!;
const REDDIT_CAPI_TEST_ID = Deno.env.get('REDDIT_CAPI_TEST_ID') || null;
const MAX_LEN = 200;

function clean(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, MAX_LEN) : null;
}

Deno.serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  const cors = corsHeaders(req);
  if (!isOriginAllowed(req.headers.get('Origin'))) {
    return new Response('Forbidden', { status: 403, headers: cors });
  }
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405, headers: cors });
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return new Response('Unauthorized', { status: 401, headers: cors });
  }

  const { data: { user }, error: authError } = await supabase.auth.getUser(authHeader.slice(7));
  if (authError || !user) {
    return new Response('Unauthorized', { status: 401, headers: cors });
  }
  if (user.is_anonymous) {
    return new Response('Forbidden', { status: 403, headers: cors });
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
  } catch {
    return new Response('Bad Request', { status: 400, headers: cors });
  }

  const surface = body.surface === 'web_app' || body.surface === 'native_app' ? body.surface : null;
  if (!surface) {
    return new Response('Bad Request', { status: 400, headers: cors });
  }

  const conversionId = clean(body.conversion_id);
  if (!conversionId) {
    return new Response('Bad Request', { status: 400, headers: cors });
  }

  // Deduplicate sign_up at-most-once per user_id so replays cannot inflate attribution/CAPI.
  const { data: existingSignUp } = await supabase
    .from('analytics_events')
    .select('id')
    .eq('event_name', 'sign_up')
    .eq('user_id', user.id)
    .limit(1)
    .maybeSingle();
  if (existingSignUp) {
    return new Response(null, { status: 204, headers: cors });
  }

  const rdtCid = clean(body.rdt_cid);
  const utmSource = clean(body.utm_source);
  const utmMedium = clean(body.utm_medium);
  const utmCampaign = clean(body.utm_campaign);
  const utmContent = clean(body.utm_content);

  const { error: logError } = await supabase.from('analytics_events').insert({
    event_name: 'sign_up',
    surface,
    rdt_cid: rdtCid,
    utm_source: utmSource,
    utm_medium: utmMedium,
    utm_campaign: utmCampaign,
    utm_content: utmContent,
    user_agent: (req.headers.get('user-agent') ?? '').slice(0, 500) || null,
    user_id: user.id,
  });
  if (logError) {
    console.error('[attribution-capi] analytics_events insert failed:', logError.message);
  }

  try {
    const event: Record<string, unknown> = {
      event_at: Date.now(),
      action_source: surface === 'web_app' ? 'WEBSITE' : 'APP',
      type: { tracking_type: 'SIGN_UP' },
      metadata: { conversion_id: conversionId },
    };
    if (rdtCid) event.click_id = rdtCid;

    const capiRes = await fetch(
      `https://ads-api.reddit.com/api/v3/pixels/${REDDIT_PIXEL_ID}/conversion_events`,
      {
        method: 'POST',
        signal: AbortSignal.timeout(10_000),
        headers: {
          Authorization: `Bearer ${REDDIT_CAPI_ACCESS_TOKEN}`,
          'Content-Type': 'application/json',
          'User-Agent': 'vacationist-capi:com.vacationist.mobile:1.43.4 (by /u/vacationist-app)',
        },
        body: JSON.stringify({
          data: {
            ...(REDDIT_CAPI_TEST_ID ? { test_id: REDDIT_CAPI_TEST_ID } : {}),
            events: [event],
          },
        }),
      },
    );
    const capiText = await capiRes.text();
    if (capiRes.ok) {
      console.log('[attribution-capi] Reddit CAPI accepted the event:', capiText);
    } else {
      console.error('[attribution-capi] Reddit CAPI rejected the event:', capiRes.status, capiText);
    }
  } catch (err) {
    console.error('[attribution-capi] Reddit CAPI call failed:', err);
  }

  return new Response(null, { status: 204, headers: cors });
});
