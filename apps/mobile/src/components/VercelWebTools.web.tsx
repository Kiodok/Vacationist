import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/react';
import { usePathname } from 'expo-router';

const SKIPPED_PATHS = new Set(['/captcha-redirect', '/captcha-callback']);

/**
 * CAPTCHA bounce routes are transient Chrome Custom Tab / ASWebAuthenticationSession
 * recovery hops for the native app, so we skip Vercel Analytics & Speed Insights there.
 */
export function shouldSkipVercelWebTools(pathname: string | null | undefined): boolean {
  return pathname != null && SKIPPED_PATHS.has(pathname);
}

export default function VercelWebTools() {
  const pathname = usePathname();
  if (shouldSkipVercelWebTools(pathname)) {
    return null;
  }

  return (
    <>
      <Analytics />
      <SpeedInsights />
    </>
  );
}
