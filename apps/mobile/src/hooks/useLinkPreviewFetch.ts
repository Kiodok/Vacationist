import { useEffect, useRef, useState } from 'react';
import { onlineManager } from '@tanstack/react-query';
import { fetchLinkPreview } from '@vacationist/api';
import type { LinkPreview } from '@vacationist/types';

interface UseLinkPreviewFetchOptions {
  url: string | null | undefined;
  initialPreview?: LinkPreview | null;
  enabled: boolean;
}

const DEBOUNCE_MS = 600;

/**
 * Debounced online-only link metadata fetcher for activity and accommodation
 * create/edit sheets. Keeps any existing preview that matches the current URL
 * and ignores stale out-of-order responses.
 */
export function useLinkPreviewFetch({ url, initialPreview = null, enabled }: UseLinkPreviewFetchOptions) {
  const [preview, setPreview] = useState<LinkPreview | null>(initialPreview);
  const [isLoading, setIsLoading] = useState(false);
  const requestSeqRef = useRef(0);
  const lastFetchedUrlRef = useRef<string | null>(initialPreview?.url ?? null);

  useEffect(() => {
    if (!enabled) return;
    setPreview(initialPreview);
    lastFetchedUrlRef.current = initialPreview?.url ?? null;
    setIsLoading(false);
  }, [enabled, initialPreview]);

  useEffect(() => {
    if (!enabled) return;

    const trimmed = (url ?? '').trim();
    if (!trimmed) {
      requestSeqRef.current += 1;
      setPreview(null);
      setIsLoading(false);
      lastFetchedUrlRef.current = null;
      return;
    }

    if (!trimmed.startsWith('https://')) {
      requestSeqRef.current += 1;
      setPreview(null);
      setIsLoading(false);
      return;
    }

    if (trimmed === lastFetchedUrlRef.current) {
      return;
    }

    // Clear stale preview from a different URL immediately.
    setPreview((prev) => (prev && prev.url === trimmed ? prev : null));

    let validSyntax = false;
    try {
      const parsed = new URL(trimmed);
      validSyntax = parsed.protocol === 'https:' && parsed.hostname.includes('.');
    } catch {
      validSyntax = false;
    }
    if (!validSyntax || !onlineManager.isOnline()) {
      setIsLoading(false);
      return;
    }

    const seq = ++requestSeqRef.current;
    const timer = setTimeout(() => {
      setIsLoading(true);
      void fetchLinkPreview(trimmed)
        .then((result) => {
          if (requestSeqRef.current !== seq) return;
          lastFetchedUrlRef.current = trimmed;
          setPreview(result);
        })
        .catch(() => {
          if (requestSeqRef.current !== seq) return;
          setPreview(null);
        })
        .finally(() => {
          if (requestSeqRef.current === seq) {
            setIsLoading(false);
          }
        });
    }, DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
    };
  }, [url, enabled]);

  const clearPreview = () => {
    requestSeqRef.current += 1;
    setPreview(null);
    setIsLoading(false);
  };

  return { preview, isLoading, clearPreview };
}
