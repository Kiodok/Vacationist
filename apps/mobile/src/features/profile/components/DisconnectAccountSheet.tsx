import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { View, Text, Pressable, Modal, ActivityIndicator, TouchableOpacity } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useThemeColors } from '@vacationist/ui';
import { useUnlinkIdentity } from '../../auth/hooks/useUnlinkIdentity';
import { SwipeToDismiss } from '../../../components/SwipeToDismiss';
import { isMutationBusy } from '../../../utils/mutationStatus';
import type { UserIdentity } from '@supabase/supabase-js';

interface DisconnectAccountSheetProps {
  visible: boolean;
  // v1.39.11 — the caller (the Sign-in Methods row the user tapped) passes the exact identity
  // to disconnect. Previously this sheet inferred "the other one" itself (first google/apple
  // identity that wasn't the current session's provider) — that only worked by coincidence
  // when exactly two providers existed; it silently picked the wrong identity for any account
  // with a third (e.g. email) identity as its current session provider.
  identity: UserIdentity | null;
  onClose: () => void;
  onDisconnected: () => void;
}

export function DisconnectAccountSheet({ visible, identity, onClose, onDisconnected }: DisconnectAccountSheetProps) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation('profile');
  const { t: tCommon } = useTranslation('common');
  const tc = useThemeColors();
  const unlink = useUnlinkIdentity();
  const isUnlinkBusy = isMutationBusy(unlink);

  function handleClose() {
    onClose();
  }

  async function handleConfirm() {
    if (!identity) return;
    try {
      await unlink.mutateAsync(identity);
      onDisconnected();
      handleClose();
    } catch {
      // Error surfaced below via unlink.isError
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose}>
      <SwipeToDismiss
        onDismiss={handleClose}
        className="bg-surface-elevated rounded-t-lg px-md pt-md"
        style={{ paddingBottom: Math.max(insets.bottom, 32) + 16 }}
      >
        <View className="items-center mb-md">
          <View className="w-[36px] h-[4px] rounded-full bg-border" />
        </View>

        <View className="flex-row items-center justify-between mb-lg">
          <Text className="text-heading-m text-text-primary font-semibold">
            {t('disconnectAccount.sheet.title')}
          </Text>
          <Pressable onPress={handleClose} hitSlop={12}>
            <Text className="text-body text-text-secondary">{tCommon('button.cancel')}</Text>
          </Pressable>
        </View>

        <Text className="text-body text-text-primary mb-lg">
          {t('disconnectAccount.sheet.body', {
            provider: identity ? t(`disconnectAccount.provider.${identity.provider}` as 'disconnectAccount.provider.google') : '',
          })}
        </Text>

        {unlink.isError && (
          <Text className="text-body-small text-danger text-center mb-md">
            {t('disconnectAccount.toast.failed')}
          </Text>
        )}

        <View className="flex-row gap-sm">
          <TouchableOpacity
            disabled={isUnlinkBusy}
            onPress={handleClose}
            style={{ flex: 1, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: tc.border, alignItems: 'center', justifyContent: 'center', opacity: isUnlinkBusy ? 0.5 : 1 }}
          >
            <Text className="text-body text-text-secondary">{tCommon('button.cancel')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            disabled={isUnlinkBusy || !identity}
            onPress={handleConfirm}
            style={{ flex: 1, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: tc.danger, alignItems: 'center', justifyContent: 'center', opacity: isUnlinkBusy || !identity ? 0.5 : 1 }}
          >
            {isUnlinkBusy ? (
              <ActivityIndicator size="small" color={tc.danger} />
            ) : (
              <Text className="text-body text-danger font-semibold">{tCommon('button.confirm')}</Text>
            )}
          </TouchableOpacity>
        </View>
      </SwipeToDismiss>
    </Modal>
  );
}
