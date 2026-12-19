import { useCallback, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  createRoadmapFeature,
  deleteRoadmapFeature,
  deleteRoadmapFeatureRequest,
  getRoadmapFeature,
  getRoadmapFeatureRequests,
  getRoadmapFeatures,
  isCurrentUserRoadmapAdmin,
  notifyRoadmapRequester,
  submitFeatureRequest,
  toggleRoadmapUpvote,
  updateRoadmapFeature,
  updateRoadmapFeatureRequestStatus,
} from '@vacationist/api';
import { isGuest } from '@vacationist/types';
import type {
  CreateRoadmapFeatureInput,
  RoadmapFeature,
  RoadmapRequestStatus,
  SubmitFeatureRequestInput,
  SupportedLocale,
  UpdateRoadmapFeatureInput,
} from '@vacationist/types';
import { useAuthStore } from '../../../stores/authStore';
import { getOrCreateRoadmapVoterId, isValidUuid } from '../utils/roadmapHelpers';

export const roadmapKeys = {
  all: ['roadmap'] as const,
  list: (voterKey: string) => ['roadmap', 'list', voterKey] as const,
  detail: (id: string, voterKey: string) => ['roadmap', 'detail', id, voterKey] as const,
  isAdmin: (userId: string) => ['roadmap', 'is-admin', userId] as const,
  requests: (userId: string) => ['roadmap', 'requests', userId] as const,
};

function useRoadmapVoter() {
  const isAuthLoading = useAuthStore((s) => s.isLoading);
  const hasSession = useAuthStore((s) => s.hasSession);
  const user = useAuthStore((s) => s.user);
  const clientVoterId = useMemo(
    () => (!isAuthLoading && !hasSession && !user ? getOrCreateRoadmapVoterId() : null),
    [isAuthLoading, hasSession, user],
  );
  const voterKey = user ? `u:${user.id}` : clientVoterId ? `v:${clientVoterId}` : 'anon';
  return { clientVoterId, voterKey, user, isAuthLoading };
}

export function useRoadmapFeatures() {
  const { clientVoterId, voterKey, isAuthLoading } = useRoadmapVoter();
  return useQuery({
    queryKey: roadmapKeys.list(voterKey),
    queryFn: () => getRoadmapFeatures(clientVoterId),
    enabled: !isAuthLoading,
    staleTime: 30_000,
    networkMode: 'online',
  });
}

export function useRoadmapFeature(featureId: string) {
  const { clientVoterId, voterKey, isAuthLoading } = useRoadmapVoter();
  const valid = isValidUuid(featureId);
  return useQuery({
    queryKey: roadmapKeys.detail(featureId, voterKey),
    queryFn: () => getRoadmapFeature(featureId, clientVoterId),
    enabled: valid && !isAuthLoading,
    staleTime: 30_000,
    networkMode: 'online',
  });
}

export function useIsRoadmapAdmin() {
  const hasSession = useAuthStore((s) => s.hasSession);
  const user = useAuthStore((s) => s.user);
  const eligible = hasSession && !!user && !isGuest(user);
  return useQuery({
    queryKey: roadmapKeys.isAdmin(user?.id ?? 'none'),
    queryFn: isCurrentUserRoadmapAdmin,
    enabled: eligible,
    staleTime: 60_000,
    networkMode: 'online',
  });
}

export function useRoadmapFeatureRequests(enabled: boolean) {
  const user = useAuthStore((s) => s.user);
  return useQuery({
    queryKey: roadmapKeys.requests(user?.id ?? 'none'),
    queryFn: getRoadmapFeatureRequests,
    enabled: enabled && !!user,
    staleTime: 15_000,
    networkMode: 'online',
  });
}

interface UpvoteRollbackContext {
  listKey: ReturnType<typeof roadmapKeys.list>;
  detailKey: ReturnType<typeof roadmapKeys.detail>;
  prevUpvoted: boolean | null;
  prevCount: number | null;
}

export function useToggleRoadmapUpvote() {
  const queryClient = useQueryClient();
  const { clientVoterId, voterKey } = useRoadmapVoter();
  const [pendingCounts, setPendingCounts] = useState<Record<string, number>>({});

  const bumpPending = useCallback((featureId: string, delta: 1 | -1) => {
    setPendingCounts((prev) => {
      const next = Math.max(0, (prev[featureId] ?? 0) + delta);
      if (next === 0) {
        const { [featureId]: _removed, ...rest } = prev;
        return rest;
      }
      return { ...prev, [featureId]: next };
    });
  }, []);

  const mutation = useMutation({
    mutationFn: (featureId: string) => toggleRoadmapUpvote(featureId, clientVoterId),
    networkMode: 'always',
    retry: false,
    onMutate: async (featureId: string): Promise<UpvoteRollbackContext> => {
      bumpPending(featureId, 1);
      const listKey = roadmapKeys.list(voterKey);
      const detailKey = roadmapKeys.detail(featureId, voterKey);
      await Promise.all([
        queryClient.cancelQueries({ queryKey: listKey }),
        queryClient.cancelQueries({ queryKey: detailKey }),
      ]);

      const currentList = queryClient.getQueryData<RoadmapFeature[]>(listKey);
      const currentDetail = queryClient.getQueryData<RoadmapFeature | null>(detailKey);
      const existing =
        currentList?.find((f) => f.id === featureId) ??
        (currentDetail && currentDetail.id === featureId ? currentDetail : null);

      const prevUpvoted = existing ? existing.has_upvoted : null;
      const prevCount = existing ? existing.upvote_count : null;

      const patchFeature = (f: RoadmapFeature): RoadmapFeature => {
        if (f.id !== featureId) return f;
        const nextUpvoted = !f.has_upvoted;
        return {
          ...f,
          has_upvoted: nextUpvoted,
          upvote_count: Math.max(0, f.upvote_count + (nextUpvoted ? 1 : -1)),
        };
      };

      if (currentList) {
        queryClient.setQueryData<RoadmapFeature[]>(listKey, currentList.map(patchFeature));
      }
      if (currentDetail) {
        queryClient.setQueryData<RoadmapFeature>(detailKey, patchFeature(currentDetail));
      }

      return { listKey, detailKey, prevUpvoted, prevCount };
    },
    onError: (_err, featureId, context) => {
      if (!context) return;
      const rollback = (f: RoadmapFeature): RoadmapFeature => {
        if (f.id !== featureId) return f;
        if (context.prevUpvoted !== null && context.prevCount !== null) {
          return { ...f, has_upvoted: context.prevUpvoted, upvote_count: context.prevCount };
        }
        const revertedUpvoted = !f.has_upvoted;
        return {
          ...f,
          has_upvoted: revertedUpvoted,
          upvote_count: Math.max(0, f.upvote_count + (revertedUpvoted ? 1 : -1)),
        };
      };

      queryClient.setQueryData<RoadmapFeature[]>(context.listKey, (old) =>
        old ? old.map(rollback) : old,
      );
      queryClient.setQueryData<RoadmapFeature | null>(context.detailKey, (old) =>
        old ? rollback(old) : old,
      );
    },
    onSuccess: (result, featureId) => {
      const listKey = roadmapKeys.list(voterKey);
      const detailKey = roadmapKeys.detail(featureId, voterKey);

      const applyServer = (f: RoadmapFeature): RoadmapFeature =>
        f.id === featureId
          ? { ...f, has_upvoted: result.upvoted, upvote_count: result.upvote_count }
          : f;

      queryClient.setQueryData<RoadmapFeature[]>(listKey, (old) =>
        old ? old.map(applyServer) : old,
      );
      queryClient.setQueryData<RoadmapFeature | null>(detailKey, (old) =>
        old ? applyServer(old) : old,
      );
    },
    onSettled: (_data, _err, featureId) => {
      bumpPending(featureId, -1);
    },
  });

  const isFeatureUpvoting = useCallback(
    (featureId: string) => Boolean(pendingCounts[featureId]),
    [pendingCounts],
  );

  return { ...mutation, isFeatureUpvoting };
}

export function useSubmitFeatureRequest() {
  return useMutation({
    mutationFn: (input: SubmitFeatureRequestInput) => submitFeatureRequest(input),
    networkMode: 'always',
    retry: false,
  });
}

export function useCreateRoadmapFeature() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateRoadmapFeatureInput) => createRoadmapFeature(input),
    networkMode: 'always',
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: roadmapKeys.all });
    },
  });
}

export function useUpdateRoadmapFeature() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateRoadmapFeatureInput }) =>
      updateRoadmapFeature(id, input),
    networkMode: 'always',
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: roadmapKeys.all });
    },
  });
}

export function useDeleteRoadmapFeature() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteRoadmapFeature(id),
    networkMode: 'always',
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: roadmapKeys.all });
    },
  });
}

export function useUpdateRoadmapFeatureRequestStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      status,
      promotedFeatureId,
    }: {
      id: string;
      status: RoadmapRequestStatus;
      promotedFeatureId?: string | null;
    }) => updateRoadmapFeatureRequestStatus(id, status, promotedFeatureId),
    networkMode: 'always',
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: roadmapKeys.all });
    },
  });
}

export function useDeleteRoadmapFeatureRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteRoadmapFeatureRequest(id),
    networkMode: 'always',
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: roadmapKeys.all });
    },
  });
}

export function useNotifyRoadmapRequester() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      feature_id: string;
      requester_email: string;
      locale: SupportedLocale;
      request_id?: string | null;
    }) => notifyRoadmapRequester(input),
    networkMode: 'always',
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: roadmapKeys.all });
    },
  });
}
