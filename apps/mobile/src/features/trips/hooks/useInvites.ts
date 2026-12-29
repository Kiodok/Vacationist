import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getActiveInvites,
  createInviteToken,
  revokeInvite,
  redeemInviteToken,
  getRecentCollaborators,
  inviteUsersToTrip,
} from '@vacationist/api';
import type { CreateInviteInput } from '@vacationist/types';
import { useToastStore } from '../../../stores/toastStore';
import { trackFeatureEvent } from '../../../utils/trackFeatureEvent';
import { isCachedExampleTrip } from '../../../utils/exampleTrip';

export function useActiveInvites(tripId: string) {
  return useQuery({
    queryKey: ['trips', tripId, 'invites'],
    queryFn: () => getActiveInvites(tripId),
    retry: 2,
    enabled: !!tripId,
  });
}

export function useCreateInvite(tripId: string) {
  const queryClient = useQueryClient();
  const addToast = useToastStore((s) => s.addToast);

  return useMutation({
    mutationKey: ['createInvite'],
    mutationFn: (input: CreateInviteInput) => createInviteToken(tripId, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['trips', tripId, 'invites'] });
      trackFeatureEvent('invite_sent', { isExampleTrip: isCachedExampleTrip(tripId) });
    },
    onError: () => {
      addToast('error', 'Failed to create invite link.');
    },
  });
}

export function useRevokeInvite(tripId: string) {
  const queryClient = useQueryClient();
  const addToast = useToastStore((s) => s.addToast);

  return useMutation({
    mutationKey: ['revokeInvite'],
    mutationFn: (tokenId: string) => revokeInvite(tokenId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['trips', tripId, 'invites'] });
      addToast('success', 'Invite revoked');
    },
    onError: () => {
      addToast('error', 'Failed to revoke invite.');
    },
  });
}

export function useRecentCollaborators() {
  return useQuery({
    queryKey: ['recent-collaborators'],
    queryFn: () => getRecentCollaborators(),
    retry: 2,
  });
}

export function useInviteUsersToTrip() {
  const addToast = useToastStore((s) => s.addToast);

  return useMutation({
    mutationKey: ['inviteUsersToTrip'],
    retry: false, // The trip is committed. Always let the caller finish navigation.
    mutationFn: ({ tripId, userIds }: { tripId: string; userIds: string[] }) =>
      inviteUsersToTrip(tripId, userIds),
    onError: () => {
      addToast('warning', 'Trip created, but inviting some people failed. You can invite them from Settings.');
    },
  });
}

export function useRedeemInvite() {
  const queryClient = useQueryClient();
  const addToast = useToastStore((s) => s.addToast);

  return useMutation({
    mutationKey: ['redeemInvite'],
    mutationFn: (token: string) => redeemInviteToken(token),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['trips'] });
      addToast('success', 'You joined the trip!');
    },
    onError: (error: Error) => {
      addToast('error', error.message || 'Failed to join trip.');
    },
  });
}
