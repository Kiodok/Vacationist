import { describe, it, expect } from 'vitest';
import {
  isWebFontNetworkRejection,
  isChromeIosInjectedScriptError,
  isWebChunkLoadErrorEvent,
  normalizeMutationErrorForSentry,
} from './sentryFilters';

describe('isWebFontNetworkRejection', () => {
  it('matches stackless web unhandled rejection NetworkError', () => {
    expect(
      isWebFontNetworkRejection({
        message: 'NetworkError: A network error occurred.',
        exception: {
          values: [
            {
              type: 'Error',
              value: 'NetworkError: A network error occurred.',
              mechanism: { type: 'auto.browser.global_handlers.onunhandledrejection' },
              stacktrace: { frames: [] },
            },
          ],
        },
      }),
    ).toBe(true);
  });

  it('matches when stacktrace is omitted entirely', () => {
    expect(
      isWebFontNetworkRejection({
        exception: {
          values: [
            {
              type: 'Error',
              value: 'NetworkError: A network error occurred.',
              mechanism: { type: 'auto.browser.global_handlers.onunhandledrejection' },
            },
          ],
        },
      }),
    ).toBe(true);
  });

  it('does NOT match when stack frames are present', () => {
    expect(
      isWebFontNetworkRejection({
        exception: {
          values: [
            {
              type: 'Error',
              value: 'NetworkError: A network error occurred.',
              mechanism: { type: 'auto.browser.global_handlers.onunhandledrejection' },
              stacktrace: { frames: [{ filename: 'app:///entry-abc123.js' }] },
            },
          ],
        },
      }),
    ).toBe(false);
  });

  it('does NOT match non-unhandledrejection mechanisms or unrelated messages', () => {
    expect(
      isWebFontNetworkRejection({
        exception: {
          values: [
            {
              type: 'Error',
              value: 'NetworkError: A network error occurred.',
              mechanism: { type: 'generic' },
            },
          ],
        },
      }),
    ).toBe(false);
    expect(
      isWebFontNetworkRejection({
        exception: {
          values: [
            {
              type: 'TypeError',
              value: 'Cannot read properties of undefined',
              mechanism: { type: 'auto.browser.global_handlers.onunhandledrejection' },
            },
          ],
        },
      }),
    ).toBe(false);
  });
});

describe('isChromeIosInjectedScriptError', () => {
  it('matches 1-3 letter minified unhandled rejection with HTML route frames', () => {
    expect(
      isChromeIosInjectedScriptError({
        exception: {
          values: [
            {
              type: 'Error',
              value: 'Ma',
              mechanism: { type: 'auto.browser.global_handlers.onunhandledrejection' },
              stacktrace: {
                frames: [
                  { filename: 'app:///join' },
                  { filename: 'app:///join' },
                ],
              },
            },
          ],
        },
      }),
    ).toBe(true);
    expect(
      isChromeIosInjectedScriptError({
        exception: {
          values: [
            {
              type: 'Error',
              value: 'Na',
              mechanism: { type: 'auto.browser.global_handlers.onunhandledrejection' },
              stacktrace: {
                frames: [{ abs_path: 'app:///login' }],
              },
            },
          ],
        },
      }),
    ).toBe(true);
  });

  it('matches __gCrWeb errors regardless of mechanism or frames', () => {
    expect(
      isChromeIosInjectedScriptError({
        exception: {
          values: [
            {
              type: 'ReferenceError',
              value: "Can't find variable: __gCrWeb",
              mechanism: { type: 'generic' },
            },
          ],
        },
      }),
    ).toBe(true);
  });

  it('does NOT match errors in real JS bundles (.js/.mjs/.cjs)', () => {
    expect(
      isChromeIosInjectedScriptError({
        exception: {
          values: [
            {
              type: 'Error',
              value: 'Ma',
              mechanism: { type: 'auto.browser.global_handlers.onunhandledrejection' },
              stacktrace: {
                frames: [{ filename: 'app:///__common-8ec13fcb.js' }],
              },
            },
          ],
        },
      }),
    ).toBe(false);
    expect(
      isChromeIosInjectedScriptError({
        exception: {
          values: [
            {
              type: 'Error',
              value: 'Na',
              mechanism: { type: 'auto.browser.global_handlers.onunhandledrejection' },
              stacktrace: {
                frames: [{ filename: 'app:///entry-abc123.js?v=1' }],
              },
            },
          ],
        },
      }),
    ).toBe(false);
  });

  it('does NOT match descriptive messages even on HTML route frames', () => {
    expect(
      isChromeIosInjectedScriptError({
        exception: {
          values: [
            {
              type: 'Error',
              value: 'Something went wrong joining the trip',
              mechanism: { type: 'auto.browser.global_handlers.onunhandledrejection' },
              stacktrace: {
                frames: [{ filename: 'app:///join' }],
              },
            },
          ],
        },
      }),
    ).toBe(false);
  });

  it('does NOT match when frames are missing or from non-app:/// origins', () => {
    expect(
      isChromeIosInjectedScriptError({
        exception: {
          values: [
            {
              type: 'Error',
              value: 'Ma',
              mechanism: { type: 'auto.browser.global_handlers.onunhandledrejection' },
              stacktrace: { frames: [] },
            },
          ],
        },
      }),
    ).toBe(false);
    expect(
      isChromeIosInjectedScriptError({
        exception: {
          values: [
            {
              type: 'Error',
              value: 'Ma',
              mechanism: { type: 'auto.browser.global_handlers.onunhandledrejection' },
              stacktrace: { frames: [{ filename: 'https://web.vacationist.app/app.js' }] },
            },
          ],
        },
      }),
    ).toBe(false);
  });
});

describe('normalizeMutationErrorForSentry', () => {
  it('passes through real Error instances unchanged', () => {
    const err = new TypeError('boom');
    expect(normalizeMutationErrorForSentry(err)).toEqual({ exception: err });
  });

  it('wraps a PostgREST error object with a non-empty code', () => {
    const { exception, extra } = normalizeMutationErrorForSentry({
      code: '23503',
      message: 'insert or update violates foreign key constraint',
      details: 'Key is not present',
      hint: 'Check parent row',
    });
    expect(exception).toBeInstanceOf(Error);
    expect(exception.name).toBe('PostgrestError');
    expect(exception.message).toBe('PostgrestError (23503): insert or update violates foreign key constraint');
    expect(extra).toEqual({
      code: '23503',
      details: 'Key is not present',
      hint: 'Check parent row',
    });
  });

  it('wraps a plain error object with an empty code as MutationError', () => {
    const { exception, extra } = normalizeMutationErrorForSentry({
      code: '',
      message: 'Unexpected empty response',
      details: 'stack text',
      hint: '',
    });
    expect(exception).toBeInstanceOf(Error);
    expect(exception.name).toBe('MutationError');
    expect(exception.message).toBe('MutationError: Unexpected empty response');
    expect(extra).toEqual({
      code: '',
      details: 'stack text',
      hint: '',
    });
  });

  it('wraps primitive errors into Error instances', () => {
    const { exception, extra } = normalizeMutationErrorForSentry('plain string failure');
    expect(exception).toBeInstanceOf(Error);
    expect(exception.message).toBe('plain string failure');
    expect(extra).toBeUndefined();
  });
});

describe('isWebChunkLoadErrorEvent', () => {
  it('matches AsyncRequireError events for Expo web chunks', () => {
    expect(
      isWebChunkLoadErrorEvent({
        exception: {
          values: [
            {
              type: 'AsyncRequireError',
              value:
                'Loading module https://web.vacationist.app/_expo/static/js/web/index-abc123.js failed.',
            },
          ],
        },
      }),
    ).toBe(true);
  });

  it('matches generic Error events when message matches Expo web static chunk load failure', () => {
    expect(
      isWebChunkLoadErrorEvent({
        exception: {
          values: [
            {
              type: 'Error',
              value:
                'Loading module https://web.vacationist.app/_expo/static/js/web/trip-def456.js failed.\n(error: https://web.vacationist.app/_expo/static/js/web/trip-def456.js)',
            },
          ],
        },
      }),
    ).toBe(true);
  });

  it('does NOT match unrelated TypeError or Error events', () => {
    expect(
      isWebChunkLoadErrorEvent({
        exception: {
          values: [
            {
              type: 'TypeError',
              value: "Cannot read properties of undefined (reading 'id')",
            },
          ],
        },
      }),
    ).toBe(false);
    expect(
      isWebChunkLoadErrorEvent({
        exception: {
          values: [
            {
              type: 'Error',
              value: 'Something went wrong loading trip data',
            },
          ],
        },
      }),
    ).toBe(false);
    expect(isWebChunkLoadErrorEvent({})).toBe(false);
  });
});
