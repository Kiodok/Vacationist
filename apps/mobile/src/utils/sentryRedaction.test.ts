import { describe, it, expect, vi } from 'vitest';

vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));
vi.mock('@sentry/react-native', () => ({
  init: vi.fn(),
  setUser: vi.fn(),
  setTag: vi.fn(),
  setContext: vi.fn(),
  addBreadcrumb: vi.fn(),
  mobileReplayIntegration: vi.fn(),
  feedbackIntegration: vi.fn(),
}));
vi.mock('expo-updates', () => ({ channel: 'test', updateId: 'u1' }));
vi.mock('expo-application', () => ({ nativeApplicationVersion: '1.43.4', nativeBuildVersion: '92' }));

import {
  redactSensitiveUrl,
  enterSensitiveScreen,
  leaveSensitiveScreen,
  isSensitiveScreenActive,
} from './sentry';

describe('sentry PII & token redaction', () => {
  it('redacts sensitive query and hash parameters', () => {
    expect(
      redactSensitiveUrl(
        'https://web.vacationist.app/callback?code=pkce123&other=ok#access_token=jwtA&refresh_token=jwtR',
      ),
    ).toBe(
      'https://web.vacationist.app/callback?code=REDACTED&other=ok#access_token=REDACTED&refresh_token=REDACTED',
    );
    expect(
      redactSensitiveUrl('https://web.vacationist.app/join?token=inv123&turnstile_token=cf999'),
    ).toBe('https://web.vacationist.app/join?token=REDACTED&turnstile_token=REDACTED');
  });

  it('tracks nested sensitive screens safely without going negative', () => {
    expect(isSensitiveScreenActive()).toBe(false);
    enterSensitiveScreen();
    enterSensitiveScreen();
    expect(isSensitiveScreenActive()).toBe(true);
    leaveSensitiveScreen();
    expect(isSensitiveScreenActive()).toBe(true);
    leaveSensitiveScreen();
    expect(isSensitiveScreenActive()).toBe(false);
    leaveSensitiveScreen();
    expect(isSensitiveScreenActive()).toBe(false);
  });
});
