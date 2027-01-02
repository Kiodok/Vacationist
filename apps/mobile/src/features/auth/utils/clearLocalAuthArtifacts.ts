import type { QueryClient } from '@tanstack/react-query';
import { storage } from '../../../utils/mmkvStorage';
import { clearUserCache } from '../../../utils/userCache';
import { clearSentryUser } from '../../../utils/sentry';
import { useFailedChatMessagesStore } from '../../../stores/failedChatMessagesStore';
import { useChatDraftStore } from '../../../stores/chatDraftStore';
import { clearAuthSnapshot } from './authSnapshot';

/**
 * Synchronously purges all account-scoped local caches, offline queues, drafts,
 * failed chat messages, and telemetry identity on sign-out, account deletion,
 * or account switch so data from one user never leaks to another.
 */
export function clearLocalAuthArtifacts(queryClient: QueryClient): void {
  storage.remove('MUTATION_QUEUE_v1');
  storage.remove('REACT_QUERY_CACHE_v2');
  useFailedChatMessagesStore.getState().clearAll();
  useChatDraftStore.getState().clearAll();
  clearUserCache();
  clearSentryUser();
  queryClient.clear();
  void clearAuthSnapshot();
}
