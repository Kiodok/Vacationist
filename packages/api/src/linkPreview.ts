import { supabase } from './client';
import { linkPreviewSchema, type LinkPreview } from '@vacationist/types';

/**
 * Fetches public Open Graph / HTML metadata for an `https://` URL via the
 * SSRF-hardened `fetch-link-preview` Edge Function. Returns `null` when the
 * user is unauthenticated, the URL is rejected, rate-limited, or unreachable.
 */
export async function fetchLinkPreview(url: string): Promise<LinkPreview | null> {
  if (!url.startsWith('https://')) return null;

  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) return null;

  const { data, error } = await supabase.functions.invoke('fetch-link-preview', {
    body: { url },
    headers: { Authorization: `Bearer ${session.access_token}` },
  });

  if (error || !data || typeof data !== 'object') {
    return null;
  }

  const parsed = linkPreviewSchema.safeParse((data as { preview?: unknown }).preview);
  return parsed.success ? parsed.data : null;
}
