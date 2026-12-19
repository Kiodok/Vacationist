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
  const user = useAuthStore((s) => s.user);
  const clientVoterId = user ? null : getOrCreateRoadmapVoterId();
  const voterKey = user ? `u:${user.id}` : clientVoterId ? `v:${clientVoterId}` : 'anon';
  return { clientVoterId, voterKey, user };
}

export function useRoadmapFeatures() {
  const { clientVoterId, voterKey } = useRoadmapVoter();
  return useQuery({
    queryKey: roadmapKeys.list(voterKey),
    queryFn: () => getRoadmapFeatures(clientVoterId),
    staleTime: 30_000,
    networkMode: 'online',
  });
}

export function useRoadmapFeature(featureId: string) {
  const { clientVoterId, voterKey } = useRoadmapVoter();
  const valid = isValidUuid(featureId);
  return useQuery({
    queryKey: roadmapKeys.detail(featureId, voterKey),
    queryFn: () => getRoadmapFeature(featureId, clientVoterId),
    enabled: valid,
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

export function useToggleRoadmapUpvote() {
  const queryClient = useQueryClient();
  const { clientVoterId, voterKey } = useRoadmapVoter();

  return useMutation({
    mutationFn: (featureId: string) => toggleRoadmapUpvote(featureId, clientVoterId),
    networkMode: 'online',
    onMutate: async (featureId: string) => {
      const listKey = roadmapKeys.list(voterKey);
      const detailKey = roadmapKeys.detail(featureId, voterKey);
      await Promise.all([
        queryClient.cancelQueries({ queryKey: listKey }),
        queryClient.cancelQueries({ queryKey: detailKey }),
      ]);

      const previousList = queryClient.getQueryData<RoadmapFeature[]>(listKey);
      const previousDetail = queryClient.getQueryData<RoadmapFeature | null>(detailKey);

      const patchFeature = (f: RoadmapFeature): RoadmapFeature => {
        if (f.id !== featureId) return f;
        const nextUpvoted = !f.has_upvoted;
        return {
          ...f,
          has_upvoted: nextUpvoted,
          upvote_count: Math.max(0, f.upvote_count + (nextUpvoted ? 1 : -1)),
        };
      };

      if (previousList) {
        queryClient.setQueryData<RoadmapFeature[]>(listKey, previousList.map(patchFeature));
      }
      if (previousDetail) {
        queryClient.setQueryData<RoadmapFeature>(detailKey, patchFeature(previousDetail));
      }

      return { previousList, previousDetail, listKey, detailKey };
    },
    onError: (_err, _featureId, context) => {
      if (!context) return;
      if (context.previousList !== undefined) {
        queryClient.setQueryData(context.listKey, context.previousList);
      }
      if (context.previousDetail !== undefined) {
        queryClient.setQueryData(context.detailKey, context.previousDetail);
      }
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
  });
}

export function useSubmitFeatureRequest() {
  return useMutation({
    mutationFn: (input: SubmitFeatureRequestInput) => submitFeatureRequest(input),
    networkMode: 'online',
  });
}

export function useCreateRoadmapFeature() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateRoadmapFeatureInput) => createRoadmapFeature(input),
    networkMode: 'online',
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
    networkMode: 'online',
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: roadmapKeys.all });
    },
  });
}

export function useDeleteRoadmapFeature() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteRoadmapFeature(id),
    networkMode: 'online',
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
    networkMode: 'online',
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: roadmapKeys.all });
    },
  });
}

export function useDeleteRoadmapFeatureRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteRoadmapFeatureRequest(id),
    networkMode: 'online',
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
    networkMode: 'online',
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: roadmapKeys.all });
    },
  });
}
