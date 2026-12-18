import { describe, it, expect, vi } from 'vitest';

vi.mock('expo-router', () => ({
  usePathname: () => '/',
}));
vi.mock('@vercel/analytics/react', () => ({
  Analytics: () => null,
}));
vi.mock('@vercel/speed-insights/react', () => ({
  SpeedInsights: () => null,
}));

import { shouldSkipVercelWebTools } from './VercelWebTools.web';

describe('shouldSkipVercelWebTools', () => {
  it('skips Vercel web tools on native CAPTCHA bounce routes', () => {
    expect(shouldSkipVercelWebTools('/captcha-redirect')).toBe(true);
    expect(shouldSkipVercelWebTools('/captcha-callback')).toBe(true);
  });

  it('keeps Vercel web tools active on normal app routes and empty pathnames', () => {
    expect(shouldSkipVercelWebTools('/login')).toBe(false);
    expect(shouldSkipVercelWebTools('/')).toBe(false);
    expect(shouldSkipVercelWebTools('/trip/123')).toBe(false);
    expect(shouldSkipVercelWebTools(null)).toBe(false);
    expect(shouldSkipVercelWebTools(undefined)).toBe(false);
  });
});
