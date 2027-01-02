// Shared environment & bounded request-reading helpers for Edge Functions.

export function getSupabaseUrl(): string {
  return Deno.env.get('SUPABASE_URL') ?? '';
}

export function isDevProject(): boolean {
  return getSupabaseUrl().includes('aejywkbkcwyanhyzhrle');
}

export function getAllowedSecretKeys(): string[] {
  const keys: string[] = [];
  const raw = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, string | undefined>;
      if (parsed.default) keys.push(parsed.default);
    } catch {
      // Fall through to legacy SUPABASE_SERVICE_ROLE_KEY.
    }
  }
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (legacy && !keys.includes(legacy)) keys.push(legacy);
  return keys;
}

export function getServiceRoleKey(): string {
  const keys = getAllowedSecretKeys();
  if (keys.length === 0) {
    throw new Error('Missing SUPABASE_SECRET_KEYS / SUPABASE_SERVICE_ROLE_KEY');
  }
  return keys[0];
}

export function getAnonKey(): string {
  const pub = Deno.env.get('SUPABASE_PUBLISHABLE_KEY');
  if (pub) return pub;
  const anon = Deno.env.get('SUPABASE_ANON_KEY');
  if (anon) return anon;
  throw new Error('Missing SUPABASE_ANON_KEY / SUPABASE_PUBLISHABLE_KEY');
}

export function getVisitorHashSalt(): string | null {
  const salt = Deno.env.get('ANALYTICS_VISITOR_HASH_SALT')?.trim();
  if (salt) return salt;
  if (isDevProject()) return 'dev-salt';
  return null;
}

export function extractClientIp(req: Request): string {
  const cfIp = req.headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  const fwd = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (fwd) return fwd;
  return 'unknown';
}

export type ReadBoundedResult =
  | { ok: true; text: string }
  | { ok: false; reason: 'too_large' | 'read_error' };

// Reads the request body incrementally while enforcing a hard UTF-8 byte ceiling
// even when Content-Length is omitted (e.g. chunked transfer encoding).
export async function readBoundedText(
  req: Request,
  maxBytes: number,
): Promise<ReadBoundedResult> {
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > maxBytes) {
    return { ok: false, reason: 'too_large' };
  }

  const reader = req.body?.getReader();
  if (!reader) {
    return { ok: true, text: '' };
  }

  const decoder = new TextDecoder('utf-8', { fatal: false });
  let total = 0;
  let text = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return { ok: false, reason: 'too_large' };
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return { ok: true, text };
  } catch {
    await reader.cancel().catch(() => {});
    return { ok: false, reason: 'read_error' };
  }
}
