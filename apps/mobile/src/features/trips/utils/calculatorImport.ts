import { Platform } from 'react-native';
import { decodeCalculatorImport } from '@vacationist/utils';
import type { CalculatorImportPayload } from '@vacationist/types';
import { createClientId } from '../../../utils/optimisticId';

const KEY = 'pendingCalculatorImport_v2';
const TTL_MS = 30 * 60 * 1000;

type RecordData = { id: string; raw: string; ts: number; owner?: string };
export type PendingImport = { id: string; payload: CalculatorImportPayload };
let memory: RecordData | null = null;

// localStorage lets an email callback resume in another tab. Use session
// storage only when local storage is blocked, so completion clears all tabs.
function storage(kind: 'localStorage' | 'sessionStorage'): Storage | undefined {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  try { return window[kind]; } catch { return; }
}

function persist(record: RecordData | null) {
  memory = record;
  for (const kind of ['localStorage', 'sessionStorage'] as const) {
    try {
      const store = storage(kind);
      if (!store) continue;
      if (memory) {
        store.setItem(KEY, JSON.stringify(memory));
        memory = null;
      } else {
        store.removeItem(KEY);
      }
    } catch { /* try the other store, then same-tab memory */ }
  }
}

function storedRecord(): string | null {
  for (const kind of ['localStorage', 'sessionStorage'] as const) {
    try {
      const raw = storage(kind)?.getItem(KEY);
      if (raw) return raw;
    } catch { /* try the other store */ }
  }
  return null;
}

function readPending(now = Date.now()): RecordData | null {
  try {
    const parsed: RecordData | null = memory ?? JSON.parse(storedRecord() ?? 'null');
    if (!parsed) return null;
    if (typeof parsed.id === 'string' && typeof parsed.raw === 'string' &&
        typeof parsed.ts === 'number' && parsed.ts <= now + 60_000 && now - parsed.ts < TTL_MS) {
      return parsed;
    }
  } catch { /* discard corrupt entries */ }
  persist(null);
  return null;
}

export function savePendingCalculatorImport(raw: string): PendingImport | null {
  const payload = decodeCalculatorImport(raw);
  if (!payload) return null;
  const current = readPending();
  const id = current?.raw === raw && !current.owner ? current.id : createClientId();
  persist({ id, raw, ts: Date.now() });
  return { id, payload };
}

export function captureCalculatorImportOnce(): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  const raw = url.searchParams.get('import');
  if (url.pathname.replace(/\/$/, '') !== '/trip/create' || !raw || !savePendingCalculatorImport(raw)) return;
  url.searchParams.delete('import');
  try { window.history.replaceState(window.history.state, '', url.href); } catch { /* restricted history */ }
}

// Only unclaimed records can initiate navigation. Backing out of the form
// must not bounce the user straight back into it.
export function peekPendingCalculatorImport(): CalculatorImportPayload | null {
  const pending = readPending();
  return pending && !pending.owner ? decodeCalculatorImport(pending.raw) : null;
}

export function resumeCalculatorImport(userId: string, param?: string): PendingImport | null {
  let pending = readPending();
  if (param && param !== pending?.raw && savePendingCalculatorImport(param)) pending = readPending();
  if (!pending || !userId || (pending.owner && pending.owner !== userId)) return null;
  const payload = decodeCalculatorImport(pending.raw);
  if (!payload) return null;
  persist({ ...pending, owner: userId });
  return { id: pending.id, payload };
}

export function clearPendingCalculatorImport(id: string): void {
  if (readPending()?.id === id) persist(null);
}
