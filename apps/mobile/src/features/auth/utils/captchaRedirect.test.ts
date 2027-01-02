import { describe, it, expect } from 'vitest';
import { isAllowedCaptchaRedirectUri } from './captchaRedirect';

describe('isAllowedCaptchaRedirectUri', () => {
  it('allows app-owned callback URIs', () => {
    expect(isAllowedCaptchaRedirectUri('vacationist://captcha-callback', false)).toBe(true);
    expect(isAllowedCaptchaRedirectUri('vacationist://captcha-callback?token=abc', false)).toBe(true);
    expect(isAllowedCaptchaRedirectUri('exp+vacationist://captcha-callback?token=abc', false)).toBe(true);
  });

  it('allows exp:// only in dev mode', () => {
    expect(isAllowedCaptchaRedirectUri('exp://192.168.1.5:8081/--/captcha-callback', true)).toBe(true);
    expect(isAllowedCaptchaRedirectUri('exp://192.168.1.5:8081/--/captcha-callback', false)).toBe(false);
  });

  it('blocks XSS, open redirect, and malformed schemes', () => {
    expect(isAllowedCaptchaRedirectUri('javascript:alert(1)', false)).toBe(false);
    expect(isAllowedCaptchaRedirectUri('javascript:alert(1)', true)).toBe(false);
    expect(isAllowedCaptchaRedirectUri('data:text/html,<script>alert(1)</script>', false)).toBe(false);
    expect(isAllowedCaptchaRedirectUri('https://evil.example/steal', false)).toBe(false);
    expect(isAllowedCaptchaRedirectUri('vacationist://other-route', false)).toBe(false);
    expect(isAllowedCaptchaRedirectUri('vacationist://captcha-callback\njavascript:alert(1)', false)).toBe(false);
    expect(isAllowedCaptchaRedirectUri('', false)).toBe(false);
    expect(isAllowedCaptchaRedirectUri(null, false)).toBe(false);
  });
});
