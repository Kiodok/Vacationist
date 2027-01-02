import { describe, it, expect, vi, beforeEach } from 'vitest';

const backing = new Map<string, string>();
vi.mock('../utils/mmkvStorage', () => ({
  storage: {
    getString: (k: string) => backing.get(k),
    set: (k: string, v: string) => { backing.set(k, v); },
    remove: (k: string) => { backing.delete(k); },
  },
}));

import { useFailedChatMessagesStore } from './failedChatMessagesStore';

const BASE_MSG = {
  localId: '__optimistic-1',
  tripId: 'trip-1',
  text: 'Hello from a tunnel',
  createdBy: 'user-1',
  createdAt: '2027-01-02T12:00:00.000Z',
  sender: { name: 'Alice', avatar_url: null },
};

describe('failedChatMessagesStore', () => {
  beforeEach(() => {
    backing.clear();
    useFailedChatMessagesStore.getState().clearAll();
  });

  it('adds, retries, fails, and removes failed messages while persisting', () => {
    useFailedChatMessagesStore.getState().addFailedMessage(BASE_MSG);
    expect(useFailedChatMessagesStore.getState().byTripId['trip-1']).toHaveLength(1);
    expect(useFailedChatMessagesStore.getState().byTripId['trip-1'][0].status).toBe('failed');
    expect(backing.has('FAILED_CHAT_MESSAGES_v1')).toBe(true);

    useFailedChatMessagesStore.getState().markRetrying('trip-1', '__optimistic-1');
    expect(useFailedChatMessagesStore.getState().byTripId['trip-1'][0].status).toBe('retrying');

    useFailedChatMessagesStore.getState().markFailed('trip-1', '__optimistic-1');
    expect(useFailedChatMessagesStore.getState().byTripId['trip-1'][0].status).toBe('failed');

    useFailedChatMessagesStore.getState().removeFailedMessage('trip-1', '__optimistic-1');
    expect(useFailedChatMessagesStore.getState().byTripId['trip-1']).toBeUndefined();
    expect(backing.has('FAILED_CHAT_MESSAGES_v1')).toBe(false);
  });

  it('deduplicates entries sharing the same localId', () => {
    useFailedChatMessagesStore.getState().addFailedMessage(BASE_MSG);
    useFailedChatMessagesStore.getState().addFailedMessage({ ...BASE_MSG, text: 'Updated text' });
    const items = useFailedChatMessagesStore.getState().byTripId['trip-1'];
    expect(items).toHaveLength(1);
    expect(items[0].text).toBe('Updated text');
  });

  it('normalizes retrying entries back to failed on reload', async () => {
    backing.set(
      'FAILED_CHAT_MESSAGES_v1',
      JSON.stringify({ 'trip-1': [{ ...BASE_MSG, status: 'retrying' }] }),
    );
    vi.resetModules();
    const fresh = await import('./failedChatMessagesStore');
    expect(fresh.useFailedChatMessagesStore.getState().byTripId['trip-1'][0].status).toBe('failed');
  });
});
