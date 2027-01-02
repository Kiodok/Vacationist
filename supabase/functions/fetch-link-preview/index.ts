import { createClient } from 'jsr:@supabase/supabase-js@2';
import { corsHeaders, handleCorsPreflight, isOriginAllowed } from '../_shared/cors.ts';
import {
  extractClientIp,
  getServiceRoleKey,
  getSupabaseUrl,
  getVisitorHashSalt,
  readBoundedText,
} from '../_shared/env.ts';

const MAX_BODY_BYTES = 4_096;
const MAX_URL_LENGTH = 2_048;
const MAX_REDIRECTS = 3;
const MAX_HTML_BYTES = 262_144;
const FETCH_TIMEOUT_MS = 5_000;
const RATE_LIMIT_MAX_REQUESTS = 30;
const RATE_LIMIT_WINDOW_SECONDS = 600;
const ANON_IP_RATE_LIMIT_MAX = 20;

const TITLE_MAX_LEN = 200;
const DESC_MAX_LEN = 300;
const SITE_NAME_MAX_LEN = 100;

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

function cleanHostname(hostname: string): string {
  return hostname.toLowerCase().replace(/^www\./, '').slice(0, SITE_NAME_MAX_LEN);
}

function isIpv4Literal(hostname: string): boolean {
  return /^(\d{1,3}\.){3}\d{1,3}$/.test(hostname);
}

function isIpv6Literal(hostname: string): boolean {
  return hostname.includes(':') || hostname.startsWith('[');
}

function isBlockedHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, '');
  if (!h || h.length > 253) return true;
  if (isIpv4Literal(h) || isIpv6Literal(h)) return true;
  if (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h.endsWith('.arpa')
  ) {
    return true;
  }
  if (!h.includes('.')) return true;
  return false;
}

function parseIpv4(ip: string): number[] | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => (/^\d+$/.test(p) ? Number.parseInt(p, 10) : -1));
  if (nums.some((n) => n < 0 || n > 255)) return null;
  return nums;
}

function isBlockedIpv4(ip: string): boolean {
  const oct = parseIpv4(ip);
  if (!oct) return true;
  const [a, b, c] = oct;
  if (a === 0) return true;
  if (a === 10) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && c === 0) return true;
  if (a === 192 && b === 0 && c === 2) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  if (a >= 224) return true;
  return false;
}

function expandIpv6(ip: string): number[] | null {
  const cleaned = ip.toLowerCase().replace(/^\[|\]$/g, '').split('%')[0];
  let ipv4Part: number[] | null = null;
  let headStr = cleaned;
  const lastColon = cleaned.lastIndexOf(':');
  if (lastColon >= 0 && cleaned.slice(lastColon + 1).includes('.')) {
    ipv4Part = parseIpv4(cleaned.slice(lastColon + 1));
    if (!ipv4Part) return null;
    headStr = cleaned.slice(0, lastColon);
  }
  const halves = headStr.split('::');
  if (halves.length > 2) return null;
  const parsePart = (s: string): number[] | null => {
    if (!s) return [];
    const tokens = s.split(':');
    const out: number[] = [];
    for (const t of tokens) {
      if (!/^[0-9a-f]{1,4}$/.test(t)) return null;
      out.push(Number.parseInt(t, 16));
    }
    return out;
  };
  const left = parsePart(halves[0]);
  if (!left) return null;
  const tail = ipv4Part
    ? [((ipv4Part[0] << 8) | ipv4Part[1]), ((ipv4Part[2] << 8) | ipv4Part[3])]
    : [];
  if (halves.length === 1) {
    const full = [...left, ...tail];
    return full.length === 8 ? full : null;
  }
  const right = parsePart(halves[1]);
  if (!right) return null;
  const rightAll = [...right, ...tail];
  const missing = 8 - left.length - rightAll.length;
  if (missing < 0) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...rightAll];
}

// Strict Global Unicast allowlist (2000::/3 minus special-purpose sub-ranges).
function isBlockedIpv6(ip: string): boolean {
  const groups = expandIpv6(ip);
  if (!groups) return true;
  const [g0, g1] = groups;
  if ((g0 & 0xe000) !== 0x2000) return true; // must be in 2000::/3
  if (g0 === 0x2001 && (g1 & 0xfe00) === 0x0000) return true; // 2001::/23 IETF protocol assignments (includes Teredo 2001::/32 & benchmarking 2001:2::/48)
  if (g0 === 0x2001 && g1 === 0x0db8) return true; // 2001:db8::/32 documentation
  if (g0 === 0x2002) return true; // 2002::/16 6to4 (can embed private IPv4)
  return false;
}

function validateUrlSyntax(raw: string): URL | null {
  if (!raw || raw.length > MAX_URL_LENGTH) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  if (parsed.port !== '' && parsed.port !== '443') return null;
  if (isBlockedHostname(parsed.hostname)) return null;
  return parsed;
}

async function resolveWithTimeout(hostname: string, type: 'A' | 'AAAA', ms: number): Promise<string[]> {
  let timer: number | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('dns_timeout')), ms);
  });
  try {
    return await Promise.race([Deno.resolveDns(hostname, type), timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function assertPublicDns(hostname: string): Promise<boolean> {
  const [aRes, aaaaRes] = await Promise.allSettled([
    resolveWithTimeout(hostname, 'A', FETCH_TIMEOUT_MS),
    resolveWithTimeout(hostname, 'AAAA', FETCH_TIMEOUT_MS),
  ]);
  const v4 = aRes.status === 'fulfilled' ? aRes.value : [];
  const v6 = aaaaRes.status === 'fulfilled' ? aaaaRes.value : [];

  if (v4.length === 0 && v6.length === 0) return false;
  for (const ip of v4) {
    if (isBlockedIpv4(ip)) return false;
  }
  for (const ip of v6) {
    if (isBlockedIpv6(ip)) return false;
  }
  return true;
}

// Single-pass HTML entity decoder to avoid double-decoding (e.g. &amp;lt; -> &lt;, not <).
function decodeHtmlEntities(input: string): string {
  return input.replace(
    /&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,
    (match, entity: string) => {
      const lower = entity.toLowerCase();
      if (lower.startsWith('#x')) {
        const code = Number.parseInt(lower.slice(2), 16);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
      }
      if (lower.startsWith('#')) {
        const code = Number.parseInt(lower.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
      }
      switch (lower) {
        case 'amp': return '&';
        case 'lt': return '<';
        case 'gt': return '>';
        case 'quot': return '"';
        case 'apos': return "'";
        case 'nbsp': return ' ';
        default: return match;
      }
    },
  );
}

function cleanText(raw: string | null | undefined, maxLen: number): string | null {
  if (!raw) return null;
  const decoded = decodeHtmlEntities(raw).replace(/\s+/g, ' ').trim();
  if (!decoded) return null;
  return decoded.length > maxLen ? `${decoded.slice(0, maxLen - 1).trimEnd()}…` : decoded;
}

function parseMetaTags(html: string): Map<string, string> {
  const map = new Map<string, string>();
  const metaRegex = /<meta\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = metaRegex.exec(html)) !== null) {
    const tag = match[0];
    const attrs = new Map<string, string>();
    const attrRegex = /([a-zA-Z_:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
    let attr: RegExpExecArray | null;
    while ((attr = attrRegex.exec(tag)) !== null) {
      const key = attr[1].toLowerCase();
      const val = attr[2] ?? attr[3] ?? attr[4] ?? '';
      attrs.set(key, val);
    }
    const content = attrs.get('content');
    if (!content) continue;
    const prop = (attrs.get('property') ?? attrs.get('name') ?? '').toLowerCase().trim();
    if (prop && !map.has(prop)) {
      map.set(prop, content);
    }
  }
  return map;
}

function parseTitleTag(html: string): string | null {
  const match = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  return match ? match[1] : null;
}

function sanitizeImageUrl(raw: string | undefined, baseUrl: URL): string | null {
  if (!raw) return null;
  const trimmed = decodeHtmlEntities(raw).trim();
  if (!trimmed) return null;
  let resolved: URL;
  try {
    resolved = new URL(trimmed, baseUrl);
  } catch {
    return null;
  }
  if (!validateUrlSyntax(resolved.toString())) return null;
  return resolved.toString();
}

async function readHeadChunk(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return '';
  let total = 0;
  const decoder = new TextDecoder('utf-8', { fatal: false });
  let combined = '';

  try {
    while (total < MAX_HTML_BYTES) {
      const { value, done } = await reader.read();
      if (done || !value) break;
      const remaining = MAX_HTML_BYTES - total;
      const slice = value.byteLength > remaining ? value.slice(0, remaining) : value;
      total += slice.byteLength;
      combined += decoder.decode(slice, { stream: true });
      if (/<\/head\s*>/i.test(combined)) break;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  combined += decoder.decode();
  return combined;
}

interface LinkPreviewPayload {
  url: string;
  title: string | null;
  description: string | null;
  image_url: string | null;
  site_name: string | null;
  fetched_at: string;
}

function fallbackPreview(rawUrl: string, hostname: string): LinkPreviewPayload {
  return {
    url: rawUrl,
    title: null,
    description: null,
    image_url: null,
    site_name: cleanHostname(hostname),
    fetched_at: new Date().toISOString(),
  };
}

async function fetchMetadataWithSsrfGuard(rawUrl: string, initialUrl: URL): Promise<LinkPreviewPayload | 'blocked'> {
  let currentUrl = initialUrl;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const isPublic = await assertPublicDns(currentUrl.hostname);
      if (!isPublic) return 'blocked';

      const res = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'VacationistLinkPreview/1.0 (+https://vacationist.app)',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
          'Accept-Language': 'en-US,en;q=0.8,de;q=0.7',
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        await res.body?.cancel().catch(() => {});
        if (!location || hop === MAX_REDIRECTS) {
          return fallbackPreview(rawUrl, currentUrl.hostname);
        }
        let nextUrl: URL;
        try {
          nextUrl = new URL(location, currentUrl);
        } catch {
          return 'blocked';
        }
        const validatedNext = validateUrlSyntax(nextUrl.toString());
        if (!validatedNext) return 'blocked';
        currentUrl = validatedNext;
        continue;
      }

      if (!res.ok) {
        await res.body?.cancel().catch(() => {});
        return fallbackPreview(rawUrl, currentUrl.hostname);
      }

      const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
      if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
        await res.body?.cancel().catch(() => {});
        return fallbackPreview(rawUrl, currentUrl.hostname);
      }

      const headHtml = await readHeadChunk(res);
      const metas = parseMetaTags(headHtml);
      const title = cleanText(
        metas.get('og:title') ?? metas.get('twitter:title') ?? parseTitleTag(headHtml),
        TITLE_MAX_LEN,
      );
      const description = cleanText(
        metas.get('og:description') ?? metas.get('twitter:description') ?? metas.get('description'),
        DESC_MAX_LEN,
      );
      const imageUrl = sanitizeImageUrl(
        metas.get('og:image:secure_url') ?? metas.get('og:image') ?? metas.get('twitter:image'),
        currentUrl,
      );
      const siteName = cleanText(metas.get('og:site_name'), SITE_NAME_MAX_LEN) ?? cleanHostname(currentUrl.hostname);

      return {
        url: rawUrl,
        title,
        description,
        image_url: imageUrl,
        site_name: siteName,
        fetched_at: new Date().toISOString(),
      };
    }

    return fallbackPreview(rawUrl, currentUrl.hostname);
  } catch (err) {
    console.warn('fetch-link-preview: remote fetch failed', currentUrl.hostname, err instanceof Error ? err.message : String(err));
    return fallbackPreview(rawUrl, currentUrl.hostname);
  } finally {
    clearTimeout(timer);
  }
}

Deno.serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  if (!isOriginAllowed(req.headers.get('Origin'))) {
    return jsonResponse({ error: 'forbidden_origin' }, 403, req);
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'method_not_allowed' }, 405, req);
  }

  const authHeader = req.headers.get('authorization') ?? '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader);
  if (!match) {
    return jsonResponse({ error: 'unauthorized' }, 401, req);
  }
  const token = match[1].trim();
  const { data: userData, error: authError } = await supabase.auth.getUser(token);
  if (authError || !userData?.user) {
    return jsonResponse({ error: 'unauthorized' }, 401, req);
  }

  const bodyResult = await readBoundedText(req, MAX_BODY_BYTES);
  if (!bodyResult.ok) {
    return jsonResponse(
      { error: bodyResult.reason === 'too_large' ? 'payload_too_large' : 'invalid_body' },
      bodyResult.reason === 'too_large' ? 413 : 400,
      req,
    );
  }

  let parsedBody: { url?: unknown };
  try {
    parsedBody = JSON.parse(bodyResult.text) as { url?: unknown };
  } catch {
    return jsonResponse({ error: 'invalid_json' }, 400, req);
  }

  if (typeof parsedBody.url !== 'string') {
    return jsonResponse({ error: 'invalid_url' }, 400, req);
  }
  const rawUrl = parsedBody.url.trim();
  const initialUrl = validateUrlSyntax(rawUrl);
  if (!initialUrl) {
    return jsonResponse({ error: 'invalid_url' }, 400, req);
  }

  const { data: allowed, error: rlError } = await supabase.rpc('check_link_preview_rate_limit', {
    p_user_id: userData.user.id,
    p_max_requests: RATE_LIMIT_MAX_REQUESTS,
    p_window_seconds: RATE_LIMIT_WINDOW_SECONDS,
  });
  if (rlError) {
    console.error('fetch-link-preview: rate limit rpc error', rlError.message);
    return jsonResponse({ error: 'server_error' }, 500, req);
  }
  if (allowed === false) {
    return jsonResponse({ error: 'rate_limited' }, 429, req);
  }

  // Secondary IP rate limit for anonymous/guest users so spinning up guest accounts cannot bypass caps.
  if (userData.user.is_anonymous) {
    const salt = getVisitorHashSalt() ?? 'lp-fallback';
    const ip = extractClientIp(req);
    const day = new Date().toISOString().split('T')[0];
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`lp|${ip}|${salt}|${day}`));
    const ipHash = 'lp:' + Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
    const { data: ipAllowed, error: ipRlError } = await supabase.rpc('check_restore_rate_limit', {
      p_ip_hash: ipHash,
      p_max_requests: ANON_IP_RATE_LIMIT_MAX,
      p_window_seconds: RATE_LIMIT_WINDOW_SECONDS,
    });
    if (ipRlError) {
      console.error('fetch-link-preview: anon IP rate limit error', ipRlError.message);
      return jsonResponse({ error: 'server_error' }, 500, req);
    }
    if (ipAllowed === false) {
      return jsonResponse({ error: 'rate_limited' }, 429, req);
    }
  }

  const result = await fetchMetadataWithSsrfGuard(rawUrl, initialUrl);
  if (result === 'blocked') {
    return jsonResponse({ error: 'invalid_url' }, 400, req);
  }

  return jsonResponse({ preview: result }, 200, req);
});
