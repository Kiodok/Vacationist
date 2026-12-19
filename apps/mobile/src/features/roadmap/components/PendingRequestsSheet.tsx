import { useState } from 'react';
import { Modal, View, Text, ScrollView, Platform, Pressable, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Button, ThemedIcon, useThemeColors, useResolvedTheme } from '@vacationist/ui';
import type { RoadmapFeatureRequest } from '@vacationist/types';
import { SwipeToDismiss } from '../../../components/SwipeToDismiss';
import { SheetScrollArea } from '../../../components/SheetScrollArea';
import { getQueryDisplayState } from '../../../hooks/useOfflineAwareQuery';
import { useToastStore } from '../../../stores/toastStore';
import { isMutationBusy } from '../../../utils/mutationStatus';
import {
  useDeleteRoadmapFeatureRequest,
  useRoadmapFeatureRequests,
  useUpdateRoadmapFeatureRequestStatus,
} from '../hooks/useRoadmap';

interface PendingRequestsSheetProps {
  visible: boolean;
  onClose: () => void;
  onPromote: (req: RoadmapFeatureRequest) => void;
}

export function PendingRequestsSheet({ visible, onClose, onPromote }: PendingRequestsSheetProps) {
  const { t } = useTranslation('roadmap');
  const tc = useThemeColors();
  const isColorful = useResolvedTheme() === 'colorful';
  const insets = useSafeAreaInsets();
  const addToast = useToastStore((s) => s.addToast);

  const [tab, setTab] = useState<'pending' | 'all'>('pending');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const requestsQuery = useRoadmapFeatureRequests(visible);
  const requestsUx = getQueryDisplayState(requestsQuery);
  const updateStatus = useUpdateRoadmapFeatureRequestStatus();
  const deleteRequest = useDeleteRoadmapFeatureRequest();
  const mutBusy = isMutationBusy(updateStatus) || isMutationBusy(deleteRequest);

  const items = (requestsQuery.data ?? []).filter((r) =>
    tab === 'pending' ? r.status === 'pending' : true,
  );

  async function handleDismiss(id: string) {
    try {
      await updateStatus.mutateAsync({ id, status: 'rejected' });
      addToast('success', t('admin.requestDismissedToast'));
    } catch {
      addToast('error', t('admin.saveError'));
    }
  }

  async function handleDelete(id: string) {
    try {
      await deleteRequest.mutateAsync(id);
      setConfirmDeleteId(null);
      addToast('success', t('admin.requestDeletedToast'));
    } catch {
      addToast('error', t('admin.deleteError'));
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <SwipeToDismiss
        onDismiss={onClose}
        className="bg-surface-elevated rounded-t-lg px-md pt-md max-h-[90%]"
        style={{
          paddingBottom: Math.max(insets.bottom, 24),
          ...(Platform.OS === 'web' ? { maxWidth: 720, width: '100%', alignSelf: 'center' } : {}),
        }}
      >
        <View className="items-center mb-md">
          <View className="w-[36px] h-[4px] rounded-full bg-border" />
        </View>

        <View className="flex-row items-center justify-between mb-sm">
          <Text className="text-heading-md text-text-primary">{t('admin.requestsTitle')}</Text>
          <Pressable onPress={onClose} hitSlop={8} className="p-xs">
            <ThemedIcon name="close" size={22} color={tc.textSecondary} />
          </Pressable>
        </View>

        <View className="flex-row gap-xs mb-md">
          {(['pending', 'all'] as const).map((key) => {
            const active = tab === key;
            return (
              <Pressable
                key={key}
                onPress={() => setTab(key)}
                className="px-md py-xs rounded-full"
                style={{
                  backgroundColor: active ? tc.primary : tc.surface,
                  borderColor: active ? tc.primary : tc.border,
                  borderWidth: 1,
                }}
              >
                <Text
                  className="text-body-small font-semibold"
                  style={{ color: active ? (isColorful ? tc.surface : '#FFFFFF') : tc.textPrimary }}
                >
                  {key === 'pending' ? t('admin.requestsTabPending') : t('admin.requestsTabAll')}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <SheetScrollArea>
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ gap: 12, paddingBottom: 12 }}
            style={{ minHeight: 160, maxHeight: 500 }}
          >
            {requestsUx.showSkeleton ? (
              <View className="py-xl items-center">
                <ActivityIndicator color={tc.primary} />
              </View>
            ) : requestsUx.showOfflineEmpty ? (
              <View className="py-xl items-center gap-sm">
                <Text className="text-body text-text-secondary text-center">
                  {t('board.offlineError')}
                </Text>
                <Button
                  label={t('board.retry')}
                  variant="secondary"
                  onPress={() => {
                    void requestsQuery.refetch();
                  }}
                />
              </View>
            ) : requestsUx.showError ? (
              <View className="py-xl items-center gap-sm">
                <Text className="text-body text-text-secondary text-center">
                  {t('admin.requestsLoadError')}
                </Text>
                <Button
                  label={t('board.retry')}
                  variant="secondary"
                  onPress={() => {
                    void requestsQuery.refetch();
                  }}
                />
              </View>
            ) : items.length === 0 ? (
              <View className="py-xl items-center">
                <Text className="text-body text-text-secondary">{t('admin.requestsEmpty')}</Text>
              </View>
            ) : (
              items.map((req) => (
                <View
                  key={req.id}
                  className="bg-surface rounded-md p-md gap-xs"
                  style={{ borderWidth: 1, borderColor: tc.border }}
                >
                  <View className="flex-row items-center justify-between gap-sm">
                    <Text className="text-body font-bold text-text-primary flex-1">
                      {req.title}
                    </Text>
                    <View
                      className="px-sm py-[2px] rounded-full"
                      style={{ backgroundColor: tc.background, borderWidth: 1, borderColor: tc.border }}
                    >
                      <Text className="text-caption font-semibold text-text-secondary">
                        {req.status === 'pending'
                          ? t('admin.requestStatusPending')
                          : req.status === 'approved'
                            ? t('admin.requestStatusApproved')
                            : t('admin.requestStatusRejected')}
                      </Text>
                    </View>
                  </View>

                  <Text className="text-body-small text-text-secondary">{req.description}</Text>

                  <Text className="text-caption text-text-muted">
                    {req.requester_email ?? t('admin.noEmailProvided')} · {req.locale.toUpperCase()}
                  </Text>

                  {confirmDeleteId === req.id ? (
                    <View className="flex-row items-center justify-between gap-sm mt-xs flex-wrap">
                      <Text className="text-body-small text-text-secondary flex-1">
                        {t('admin.deleteRequestConfirm')}
                      </Text>
                      <View className="flex-row gap-xs">
                        <Button
                          label={t('request.cancel')}
                          variant="secondary"
                          disabled={mutBusy}
                          onPress={() => setConfirmDeleteId(null)}
                        />
                        <Pressable
                          onPress={() => {
                            void handleDelete(req.id);
                          }}
                          disabled={mutBusy}
                          className="min-h-[48px] rounded-md px-md items-center justify-center"
                          style={{
                            backgroundColor: tc.danger,
                            opacity: mutBusy ? 0.5 : 1,
                          }}
                        >
                          <Text
                            className="text-body font-semibold"
                            style={{ color: isColorful ? tc.surface : '#FFFFFF' }}
                          >
                            {t('admin.deleteRequest')}
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : (
                    <View className="flex-row gap-xs mt-xs flex-wrap">
                      {req.status === 'pending' && (
                        <>
                          <Button
                            label={t('admin.approveAndAdd')}
                            disabled={mutBusy}
                            onPress={() => onPromote(req)}
                          />
                          <Button
                            label={t('admin.dismiss')}
                            variant="secondary"
                            disabled={mutBusy}
                            loading={isMutationBusy(updateStatus) && updateStatus.variables?.id === req.id}
                            onPress={() => {
                              void handleDismiss(req.id);
                            }}
                          />
                        </>
                      )}
                      <Pressable
                        onPress={() => setConfirmDeleteId(req.id)}
                        disabled={mutBusy}
                        className="px-sm py-xs rounded-md justify-center"
                        style={{ opacity: mutBusy ? 0.5 : 1 }}
                        hitSlop={6}
                      >
                        <Text className="text-body-small font-semibold" style={{ color: tc.danger }}>
                          {t('admin.deleteRequest')}
                        </Text>
                      </Pressable>
                    </View>
                  )}
                </View>
              ))
            )}
          </ScrollView>
        </SheetScrollArea>
      </SwipeToDismiss>
    </Modal>
  );
}
