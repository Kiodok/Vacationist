import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { encodeCalculatorImport } from '@vacationist/utils';
import {
  captureCalculatorImportOnce, clearPendingCalculatorImport, peekPendingCalculatorImport,
  resumeCalculatorImport, savePendingCalculatorImport,
} from './calculatorImport';

vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));
vi.mock('../../../utils/optimisticId', () => ({ createClientId: () => crypto.randomUUID() }));

const raw = encodeCalculatorImport({
  v: 1, source: 'budget', title: 'Zürich', currency: 'CHF', travelers: 2,
  nights: 2, budget_per_person: 100, total_budget: 200, categories: [],
});

function fakeStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  };
}

describe('calculator authentication handoff', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', {
      localStorage: fakeStorage(), sessionStorage: fakeStorage(),
      history: { replaceState: vi.fn() },
      location: { href: 'https://web.vacationist.app/trip/create?import=' + raw + '&lang=de' },
    });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('preserves a signed-out landing through a callback in another tab', () => {
    captureCalculatorImportOnce();
    expect(window.history.replaceState).toHaveBeenCalledWith(undefined, '', 'https://web.vacationist.app/trip/create?lang=de');
    expect(resumeCalculatorImport('')).toBeNull();
    expect(peekPendingCalculatorImport()?.title).toBe('Zürich');
    vi.stubGlobal('window', { localStorage: window.localStorage, sessionStorage: fakeStorage() });
    const saved = resumeCalculatorImport('member')!;
    expect(saved.payload.currency).toBe('CHF');
    expect(peekPendingCalculatorImport()).toBeNull();
    expect(resumeCalculatorImport('another')).toBeNull();
    expect(resumeCalculatorImport('member')?.id).toBe(saved.id);
    clearPendingCalculatorImport(saved.id);
    expect(resumeCalculatorImport('member')).toBeNull();
  });

  it.each([true, false])('expires entries in both storage modes (local = %s)', (local) => {
    if (!local) vi.stubGlobal('window', { sessionStorage: fakeStorage() });
    savePendingCalculatorImport(raw);
    vi.advanceTimersByTime(30 * 60 * 1000);
    expect(peekPendingCalculatorImport()).toBeNull();
  });

  it('survives a same-tab callback when localStorage writes fail', () => {
    const sessionStorage = fakeStorage();
    vi.stubGlobal('window', {
      sessionStorage, localStorage: { ...fakeStorage(), setItem() { throw new Error('quota'); } },
    });
    const first = savePendingCalculatorImport(raw)!;
    expect(sessionStorage.getItem('pendingCalculatorImport_v2')).toContain(first.id);
    expect(resumeCalculatorImport('member')?.id).toBe(first.id);
  });

  it('does not clear a newer import when an earlier request finishes', () => {
    const first = savePendingCalculatorImport(raw)!;
    const next = savePendingCalculatorImport(encodeCalculatorImport({ ...first.payload, title: 'Berlin' }))!;
    clearPendingCalculatorImport(first.id);
    expect(resumeCalculatorImport('member')?.id).toBe(next.id);
  });
});
