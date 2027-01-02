import { create } from 'zustand';
import type { MessageSender } from '@vacationist/types';
import { storage } from '../utils/mmkvStorage';

const STORAGE_KEY = 'FAILED_CHAT_MESSAGES_v1';

export type FailedChatMessageStatus = 'failed' | 'retrying';

export interface FailedChatMessage {
  localId: string;
  tripId: string;
  text: string;
  createdBy: string;
  createdAt: string;
  sender: MessageSender | null;
  status: FailedChatMessageStatus;
}

interface FailedChatMessagesState {
  byTripId: Record<string, FailedChatMessage[]>;
  addFailedMessage: (message: Omit<FailedChatMessage, 'status'>) => void;
  markRetrying: (tripId: string, localId: string) => void;
  markFailed: (tripId: string, localId: string) => void;
  removeFailedMessage: (tripId: string, localId: string) => void;
  clearTrip: (tripId: string) => void;
  clearAll: () => void;
}

function loadPersisted(): Record<string, FailedChatMessage[]> {
  try {
    const raw = storage.getString(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, FailedChatMessage[]>;
    if (!parsed || typeof parsed !== 'object') return {};
    const normalized: Record<string, FailedChatMessage[]> = {};
    for (const [tripId, items] of Object.entries(parsed)) {
      if (!Array.isArray(items) || items.length === 0) continue;
      // If the app terminated mid-retry, surface those messages as retryable again.
      normalized[tripId] = items.map((item) => ({ ...item, status: 'failed' }));
    }
    return normalized;
  } catch {
    return {};
  }
}

function persist(byTripId: Record<string, FailedChatMessage[]>): void {
  try {
    const hasEntries = Object.values(byTripId).some((items) => items.length > 0);
    if (!hasEntries) {
      storage.remove(STORAGE_KEY);
    } else {
      storage.set(STORAGE_KEY, JSON.stringify(byTripId));
    }
  } catch {
    // Best-effort persistence — in-memory state still protects the current session.
  }
}

export const useFailedChatMessagesStore = create<FailedChatMessagesState>((set) => ({
  byTripId: loadPersisted(),

  addFailedMessage: (message) =>
    set((state) => {
      const existing = state.byTripId[message.tripId] ?? [];
      const nextItem: FailedChatMessage = { ...message, status: 'failed' };
      const withoutDup = existing.filter((m) => m.localId !== message.localId);
      const next = { ...state.byTripId, [message.tripId]: [...withoutDup, nextItem] };
      persist(next);
      return { byTripId: next };
    }),

  markRetrying: (tripId, localId) =>
    set((state) => {
      const existing = state.byTripId[tripId];
      if (!existing) return state;
      const next = {
        ...state.byTripId,
        [tripId]: existing.map((m) =>
          m.localId === localId ? { ...m, status: 'retrying' as const } : m,
        ),
      };
      persist(next);
      return { byTripId: next };
    }),

  markFailed: (tripId, localId) =>
    set((state) => {
      const existing = state.byTripId[tripId];
      if (!existing) return state;
      const next = {
        ...state.byTripId,
        [tripId]: existing.map((m) =>
          m.localId === localId ? { ...m, status: 'failed' as const } : m,
        ),
      };
      persist(next);
      return { byTripId: next };
    }),

  removeFailedMessage: (tripId, localId) =>
    set((state) => {
      const existing = state.byTripId[tripId];
      if (!existing) return state;
      const filtered = existing.filter((m) => m.localId !== localId);
      if (filtered.length === existing.length) return state;
      const next = { ...state.byTripId };
      if (filtered.length === 0) {
        delete next[tripId];
      } else {
        next[tripId] = filtered;
      }
      persist(next);
      return { byTripId: next };
    }),

  clearTrip: (tripId) =>
    set((state) => {
      if (!(tripId in state.byTripId)) return state;
      const next = { ...state.byTripId };
      delete next[tripId];
      persist(next);
      return { byTripId: next };
    }),

  clearAll: () => {
    storage.remove(STORAGE_KEY);
    set({ byTripId: {} });
  },
}));
