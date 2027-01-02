import { createClient } from 'jsr:@supabase/supabase-js@2';
import { constantTimeEqual } from '../_shared/constantTimeEqual.ts';
import { getServiceRoleKey, getSupabaseUrl } from '../_shared/env.ts';

const FRANKFURTER_LATEST_URL = 'https://api.frankfurter.dev/v1/latest?base=EUR';
const FRANKFURTER_CURRENCIES_URL = 'https://api.frankfurter.dev/v1/currencies';
const EXCHANGERATE_API_URL = 'https://open.er-api.com/v6/latest/EUR';
const RESEND_API_URL = 'https://api.resend.com/emails';
const MISSING_GRACE_HOURS = 20;

interface FrankfurterLatest {
  amount: number;
  base: string;
  date: string;
  rates: Record<string, number>;
}

interface ExchangeRateApiLatest {
  result: string;
  time_last_update_utc: string;
  rates: Record<string, number>;
}

interface CurrencyCatalogRow {
  code: string;
  is_rate_available: boolean;
  missing_since: string | null;
}

interface DriftEvent {
  currency_code: string;
  change_type: 'lost' | 'gained' | 'new_unknown';
  details: string;
}

interface RateRow {
  currency: string;
  rate: number;
  as_of: string;
  source: 'ecb' | 'exchangerate-api';
}

const supabase = createClient(
  getSupabaseUrl(),
  getServiceRoleKey(),
  { auth: { persistSession: false } },
);

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function isValidRate(rate: unknown): rate is number {
  return typeof rate === 'number' && Number.isFinite(rate) && rate > 0;
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function fetchExchangeRateApi(): Promise<Record<string, number> | null> {
  try {
    const res = await fetch(EXCHANGERATE_API_URL, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) {
      console.error('ExchangeRate-API request failed', res.status);
      return null;
    }
    const data = (await res.json()) as ExchangeRateApiLatest;
    if (data.result !== 'success' || !data.rates || typeof data.rates !== 'object') {
      console.error('ExchangeRate-API returned an unexpected payload', data.result);
      return null;
    }
    return data.rates;
  } catch (err) {
    console.error('ExchangeRate-API fetch threw', err);
    return null;
  }
}

async function sendDriftAlertEmail(events: DriftEvent[]): Promise<boolean> {
  const apiKey = Deno.env.get('RESEND_API_KEY');
  const alertEmail = Deno.env.get('FX_ALERT_EMAIL');
  if (!apiKey || !alertEmail || events.length === 0) return false;

  const lines = events.map((e) =>
    `- [${escapeHtml(e.change_type.toUpperCase())}] ${escapeHtml(e.currency_code)}: ${escapeHtml(e.details)}`,
  );
  const html = `
    <h2>Vacationist — currency feed change detected</h2>
    <p>The daily FX rate fetch found ${events.length} change(s):</p>
    <pre>${lines.join('\n')}</pre>
    <p>Check public.currency_catalog / public.currency_drift_alerts for full detail.</p>
  `;

  try {
    const res = await fetch(RESEND_API_URL, {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'Vacationist Alerts <alerts@vacationist.app>',
        to: [alertEmail],
        subject: `Vacationist: ${events.length} currency feed change(s) detected`,
        html,
      }),
    });
    if (!res.ok) {
      console.error('Resend email failed', res.status, await res.text());
      return false;
    }
    return true;
  } catch (err) {
    console.error('Resend email threw', err);
    return false;
  }
}

async function handleFetch(): Promise<Response> {
  const [latestRes, currenciesRes, secondaryRates] = await Promise.all([
    fetch(FRANKFURTER_LATEST_URL, { signal: AbortSignal.timeout(10_000) }),
    fetch(FRANKFURTER_CURRENCIES_URL, { signal: AbortSignal.timeout(10_000) }),
    fetchExchangeRateApi(),
  ]);

  if (!latestRes.ok || !currenciesRes.ok) {
    return jsonResponse({ error: 'Frankfurter API request failed' }, 502);
  }

  const latest = (await latestRes.json()) as FrankfurterLatest;
  const allTrackedCurrencies = (await currenciesRes.json()) as Record<string, string>;

  if (!latest?.rates || typeof latest.rates !== 'object' || typeof latest.date !== 'string') {
    return jsonResponse({ error: 'Invalid upstream FX payload' }, 502);
  }

  const { data: catalog, error: catalogErr } = await supabase
    .from('currency_catalog')
    .select('code, is_rate_available, missing_since');

  if (catalogErr || !catalog) {
    console.error('currency_catalog select failed:', catalogErr?.message);
    return jsonResponse({ error: 'Internal error' }, 500);
  }

  const trackedCodes = new Set((catalog as CurrencyCatalogRow[]).map((c) => c.code));
  const frankfurterCodes = new Set<string>(['EUR']);

  const rows: RateRow[] = [{ currency: 'EUR', rate: 1, as_of: latest.date, source: 'ecb' }];

  for (const [currency, rate] of Object.entries(latest.rates)) {
    if (!isValidRate(rate)) {
      console.warn('Skipping invalid Frankfurter rate for', currency);
      continue;
    }
    frankfurterCodes.add(currency);
    rows.push({ currency, rate, as_of: latest.date, source: 'ecb' });
  }

  if (secondaryRates) {
    for (const [currency, rate] of Object.entries(secondaryRates)) {
      if (frankfurterCodes.has(currency)) continue;
      if (!isValidRate(rate)) {
        console.warn('Skipping invalid ExchangeRate-API rate for', currency);
        continue;
      }
      rows.push({ currency, rate, as_of: latest.date, source: 'exchangerate-api' });
    }
  }

  const todaysCodes = new Set<string>(rows.map((r) => r.currency));
  const rowsToInsert = rows.filter((r) => trackedCodes.has(r.currency));

  if (rowsToInsert.length > 0) {
    const { error: upsertErr } = await supabase
      .from('exchange_rates')
      .upsert(rowsToInsert, { onConflict: 'currency,as_of' });
    if (upsertErr) {
      console.error('exchange_rates upsert failed:', upsertErr.message);
      return jsonResponse({ error: 'Internal error' }, 500);
    }
  }

  const driftEvents: DriftEvent[] = [];
  const nowIso = new Date().toISOString();

  for (const entry of catalog as CurrencyCatalogRow[]) {
    const availableToday = todaysCodes.has(entry.code);

    if (entry.is_rate_available && !availableToday) {
      if (!entry.missing_since) {
        const { error: missErr } = await supabase
          .from('currency_catalog')
          .update({ missing_since: nowIso })
          .eq('code', entry.code);
        if (missErr) console.error('currency_catalog missing_since update failed:', entry.code, missErr.message);
        continue;
      }
      const missingSinceMs = new Date(entry.missing_since).getTime();
      const hoursMissing = (Date.now() - missingSinceMs) / (1000 * 60 * 60);
      if (hoursMissing >= MISSING_GRACE_HOURS) {
        const { error: lostErr } = await supabase
          .from('currency_catalog')
          .update({ is_rate_available: false })
          .eq('code', entry.code);
        if (lostErr) console.error('currency_catalog lost update failed:', entry.code, lostErr.message);
        driftEvents.push({
          currency_code: entry.code,
          change_type: 'lost',
          details: `No longer priced by either the Frankfurter/ECB or ExchangeRate-API feed as of ${latest.date} (missing since ${entry.missing_since}). Possible real-world cause: currency retirement (e.g. Eurozone accession).`,
        });
      }
    } else if (!entry.is_rate_available && availableToday) {
      const sourceLabel = frankfurterCodes.has(entry.code) ? 'Frankfurter/ECB' : 'ExchangeRate-API';
      const { error: gainedErr } = await supabase
        .from('currency_catalog')
        .update({ is_rate_available: true, missing_since: null })
        .eq('code', entry.code);
      if (gainedErr) console.error('currency_catalog gained update failed:', entry.code, gainedErr.message);
      driftEvents.push({
        currency_code: entry.code,
        change_type: 'gained',
        details: `Now priced by ${sourceLabel} as of ${latest.date}. Auto-conversion and "Show in X" are now available for this currency.`,
      });
    } else if (entry.is_rate_available && availableToday && entry.missing_since) {
      const { error: clearErr } = await supabase
        .from('currency_catalog')
        .update({ missing_since: null })
        .eq('code', entry.code);
      if (clearErr) console.error('currency_catalog clear missing_since failed:', entry.code, clearErr.message);
    }
  }

  const { data: previouslyReported, error: prevErr } = await supabase
    .from('currency_drift_alerts')
    .select('currency_code')
    .eq('change_type', 'new_unknown');
  if (prevErr) {
    console.error('currency_drift_alerts select failed:', prevErr.message);
  }
  const alreadyReportedCodes = new Set((previouslyReported ?? []).map((r: { currency_code: string }) => r.currency_code));

  for (const code of Object.keys(allTrackedCurrencies)) {
    if (!trackedCodes.has(code) && !alreadyReportedCodes.has(code)) {
      driftEvents.push({
        currency_code: code,
        change_type: 'new_unknown',
        details: `Frankfurter tracks "${allTrackedCurrencies[code]}" (${code}), which is not in currency_catalog at all. Add it via migration if relevant to Vacationist's supported region.`,
      });
    }
  }

  if (driftEvents.length > 0) {
    const emailSent = await sendDriftAlertEmail(driftEvents);
    const { error: alertErr } = await supabase.from('currency_drift_alerts').insert(
      driftEvents.map((e) => ({
        currency_code: e.currency_code,
        change_type: e.change_type,
        details: e.details,
        emailed_at: emailSent ? nowIso : null,
      })),
    );
    if (alertErr) console.error('currency_drift_alerts insert failed:', alertErr.message);
  }

  return jsonResponse({
    as_of: latest.date,
    rates_upserted: rowsToInsert.length,
    secondary_source_used: !!secondaryRates,
    drift_events: driftEvents.length,
  });
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  const authHeader = req.headers.get('Authorization');
  const fxSecret = Deno.env.get('FX_RATES_SECRET');
  if (!authHeader || !fxSecret || !(await constantTimeEqual(authHeader, `Bearer ${fxSecret}`))) {
    return new Response('Unauthorized', { status: 401 });
  }

  try {
    return await handleFetch();
  } catch (err) {
    console.error('fetch-exchange-rates failed', err);
    return jsonResponse({ error: 'Internal error' }, 500);
  }
});
