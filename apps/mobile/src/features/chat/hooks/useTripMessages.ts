import { onlineManager, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getTripMessages, createMessage } from '@vacationist/api';
import type {
  MessageSender,
  TripMessageWithSender,
  CreateTripMessageVariables,
  UpdateTripMessageVariables,
  DeleteTripMessageVariables,
} from '@vacationist/types';
import { i18n } from '@vacationist/i18n';
import { createOptimisticId } from '../../../utils/optimisticId';
import { useToastStore } from '../../../stores/toastStore';
import { useAuthStore } from '../../../stores/authStore';
import { useFailedChatMessagesStore, type FailedChatMessage } from '../../../stores/failedChatMessagesStore';
import {
  prependMessage,
  replaceMessage,
  removeMessage,
  resolveOptimistic,
  type MessagesData,
} from '../utils/messageCache';

export function useTripMessages(tripId: string) {
  return useInfiniteQuery({
    queryKey: ['trips', tripId, 'messages'],
    queryFn: ({ pageParam }) => getTripMessages(tripId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    retry: 2,
    enabled: !!tripId,
  });
}

// mutationFn + onSuccess (surgical cache patch, no invalidation — invalidating
// an infinite query refetches every loaded page) live in mutationDefaults so
// persisted mutations replay correctly after a cold start. Hooks keep
// onMutate (optimistic update) and onError (rollback + toast).

interface CreateMessageContext {
  optimisticId: string;
  createdAt: string;
  createdBy: string;
  text: string;
  sender: MessageSender | null;
}

export function useCreateMessage() {
  const queryClient = useQueryClient();
  const addToast = useToastStore((s) => s.addToast);

  return useMutation<TripMessageWithSender, Error, CreateTripMessageVariables, CreateMessageContext>({
    mutationKey: ['createTripMessage'],
    onMutate: async ({ tripId, input, localId }) => {
      await queryClient.cancelQueries({ queryKey: ['trips', tripId, 'messages'] });

      const user = useAuthStore.getState().user;
      const now = new Date().toISOString();
      const optimisticId = localId ?? createOptimisticId();
      const sender: MessageSender | null = user ? { name: user.name, avatar_url: user.avatar_url } : null;
      const text = input.text.trim();
      const createdBy = user?.id ?? '';
      const optimistic: TripMessageWithSender = {
        id: optimisticId,
        trip_id: tripId,
        created_by: createdBy,
        text,
        created_at: now,
        updated_at: now,
        deleted_at: null,
        sender,
      };
      queryClient.setQueryData<MessagesData>(
        ['trips', tripId, 'messages'],
        (old) => prependMessage(old, optimistic),
      );
      return { optimisticId, createdAt: now, createdBy, text, sender };
    },
    onError: (_err, { tripId }, context) => {
      let alreadyRecorded = false;
      if (context) {
        queryClient.setQueryData<MessagesData>(
          ['trips', tripId, 'messages'],
          (old) => old && removeMessage(old, context.optimisticId),
        );
        const failedStore = useFailedChatMessagesStore.getState();
        alreadyRecorded = (failedStore.byTripId[tripId] ?? []).some(
          (m) => m.localId === context.optimisticId,
        );
        if (!alreadyRecorded) {
          failedStore.addFailedMessage({
            localId: context.optimisticId,
            tripId,
            text: context.text,
            createdBy: context.createdBy,
            createdAt: context.createdAt,
            sender: context.sender,
          });
        }
      }
      if (!alreadyRecorded) {
        addToast('error', i18n.t('chat:toast.sendFailed'));
      }
    },
  });
}

// Non-persisted retry: networkMode 'always' ensures offline taps fail fast instead
// of pausing silently and leaving the message stuck in 'retrying'.
export function useRetryFailedMessage() {
  const queryClient = useQueryClient();
  const addToast = useToastStore((s) => s.addToast);

  return useMutation<TripMessageWithSender, Error, FailedChatMessage>({
    networkMode: 'always',
    retry: false,
    mutationFn: async (failed) => {
      if (!onlineManager.isOnline()) {
        throw new Error('Offline');
      }
      return createMessage(failed.tripId, { text: failed.text });
    },
    onMutate: (failed) => {
      useFailedChatMessagesStore.getState().markRetrying(failed.tripId, failed.localId);
    },
    onSuccess: (message, failed) => {
      queryClient.setQueryData<MessagesData>(
        ['trips', failed.tripId, 'messages'],
        (old) => resolveOptimistic(old, message, failed.localId),
      );
      useFailedChatMessagesStore.getState().removeFailedMessage(failed.tripId, failed.localId);
    },
    onError: (_err, failed) => {
      useFailedChatMessagesStore.getState().markFailed(failed.tripId, failed.localId);
      addToast('error', i18n.t('chat:toast.retryFailed'));
    },
  });
}

export function useUpdateMessage() {
  const queryClient = useQueryClient();
  const addToast = useToastStore((s) => s.addToast);

  return useMutation<TripMessageWithSender, Error, UpdateTripMessageVariables, { previous: MessagesData | undefined }>({
    mutationKey: ['updateTripMessage'],
    onMutate: async ({ messageId, tripId, input }) => {
      await queryClient.cancelQueries({ queryKey: ['trips', tripId, 'messages'] });
      const previous = queryClient.getQueryData<MessagesData>(['trips', tripId, 'messages']);
      queryClient.setQueryData<MessagesData>(
        ['trips', tripId, 'messages'],
        (old) =>
          old &&
          replaceMessage(old, {
            id: messageId,
            text: input.text.trim(),
            updated_at: new Date().toISOString(),
          }),
      );
      return { previous };
    },
    onError: (_err, { tripId }, context) => {
      if (context !== undefined) {
        queryClient.setQueryData(['trips', tripId, 'messages'], context.previous);
      }
      addToast('error', i18n.t('chat:toast.updateFailed'));
    },
  });
}

export function useDeleteMessage() {
  const queryClient = useQueryClient();
  const addToast = useToastStore((s) => s.addToast);

  return useMutation<void, Error, DeleteTripMessageVariables, { previous: MessagesData | undefined }>({
    mutationKey: ['deleteTripMessage'],
    onMutate: async ({ messageId, tripId }) => {
      await queryClient.cancelQueries({ queryKey: ['trips', tripId, 'messages'] });
      const previous = queryClient.getQueryData<MessagesData>(['trips', tripId, 'messages']);
      queryClient.setQueryData<MessagesData>(
        ['trips', tripId, 'messages'],
        (old) => old && removeMessage(old, messageId),
      );
      return { previous };
    },
    onError: (_err, { tripId }, context) => {
      if (context !== undefined) {
        queryClient.setQueryData(['trips', tripId, 'messages'], context.previous);
      }
      addToast('error', i18n.t('chat:toast.deleteFailed'));
    },
  });
}
