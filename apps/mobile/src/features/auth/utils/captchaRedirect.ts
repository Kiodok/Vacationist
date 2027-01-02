export const ALLOWED_CAPTCHA_REDIRECT_URIS = [
  'vacationist://captcha-callback',
  'exp+vacationist://captcha-callback',
] as const;

/**
 * Validates that a captcha redirect target is strictly an app-owned callback URI.
 * Blocks DOM XSS / open redirects (`javascript:`, `data:`, external `https://`, etc.).
 */
export function isAllowedCaptchaRedirectUri(
  uri: string | null | undefined,
  isDev: boolean,
): boolean {
  if (!uri || typeof uri !== 'string') return false;
  const trimmed = uri.trim();
  if (!trimmed) return false;
  // Disallow control characters, whitespace, or embedded credentials/fragments
  if (/[\s\u0000-\u001F\u007F]/.test(trimmed)) return false;

  const base = trimmed.split('?')[0] ?? '';
  if ((ALLOWED_CAPTCHA_REDIRECT_URIS as readonly string[]).includes(base)) {
    return true;
  }

  if (isDev && base.startsWith('exp://')) {
    return /^exp:\/\/[a-zA-Z0-9.:-]+(?:\/[a-zA-Z0-9._/-]*)?$/.test(base);
  }

  return false;
}
