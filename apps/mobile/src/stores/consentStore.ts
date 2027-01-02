import { Platform } from 'react-native';
import { create } from 'zustand';
import { storage } from '../utils/mmkvStorage';

// Used on web.vacationist.app (cookie/pixel + first-party analytics consent) and Android
// (optional one-time Reddit CAPI sign-up attribution consent). iOS never fires Reddit
// attribution and never prompts. Mirrors marketing/site/consent.js's storage shape
// (schema-versioned decision + timestamp).
export type ConsentDecision = 'granted' | 'denied' | null;

interface ConsentState {
  decision: ConsentDecision;
  accept: () => void;
  decline: () => void;
}

const STORAGE_KEY = Platform.OS === 'web' ? 'web_consent' : 'android_attribution_consent';
const SCHEMA = 1;

function loadPersistedConsent(): ConsentDecision {
  try {
    const raw = storage.getString(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.v === SCHEMA && (parsed.decision === 'granted' || parsed.decision === 'denied')) {
      return parsed.decision;
    }
  } catch {
    // malformed entry — treat as undecided, banner will re-prompt
  }
  return null;
}

function persist(decision: 'granted' | 'denied'): void {
  try {
    storage.set(STORAGE_KEY, JSON.stringify({ v: SCHEMA, decision, ts: new Date().toISOString() }));
  } catch {
    // storage unavailable (private mode etc.) — decision still applies for this session
  }
}

export const useConsentStore = create<ConsentState>()((set) => ({
  decision: loadPersistedConsent(),
  accept: () => {
    persist('granted');
    set({ decision: 'granted' });
  },
  decline: () => {
    persist('denied');
    set({ decision: 'denied' });
  },
}));
