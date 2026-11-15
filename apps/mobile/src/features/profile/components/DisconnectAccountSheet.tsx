import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { View, Text, Pressable, Modal, ActivityIndicator, TouchableOpacity } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { useThemeColors } from '@vacationist/ui';
import { getSession } from '@vacationist/api';
import { useLinkedIdentities, useUnlinkIdentity } from '../../auth/hooks/useUnlinkIdentity';
import { SwipeToDismiss } from '../../../components/SwipeToDismiss';

interface DisconnectAccountSheetProps {
  visible: boolean;
  onClose: () => void;
  onDisconnected: () => void;
}

// v1.39.10 — the "Disconnect other Account" row only shows once both Google and Apple are
// linked to this account, so "the other one" means whichever of the two is NOT the provider
// this session is currently authenticated with — read from the session's own app_metadata
// rather than guessed, so disconnecting never risks removing the login the user is actively
// using right now.
export function DisconnectAccountSheet({ visible, onClose, onDisconnected }: DisconnectAccountSheetProps) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation('profile');
  const { t: tCommon } = useTranslation('common');
  const tc = useThemeColors();
  const { data: identities } = useLinkedIdentities();
  const { data: currentProvider } = useQuery({
    queryKey: ['current-auth-provider'],
    queryFn: async () => {
      const session = await getSession();
      return (session?.user.app_metadata?.provider as string | undefined) ?? null;
    },
  });
  const unlink = useUnlinkIdentity();

  const otherIdentity = (identities ?? []).find(
    (i) => (i.provider === 'google' || i.provider === 'apple') && i.provider !== currentProvider,
  );

  function handleClose() {
    onClose();
  }

  async function handleConfirm() {
    if (!otherIdentity) return;
    try {
      await unlink.mutateAsync(otherIdentity);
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
            provider: otherIdentity ? t(`disconnectAccount.provider.${otherIdentity.provider}` as 'disconnectAccount.provider.google') : '',
          })}
        </Text>

        {unlink.isError && (
          <Text className="text-body-small text-danger text-center mb-md">
            {t('disconnectAccount.toast.failed')}
          </Text>
        )}

        <View className="flex-row gap-sm">
          <TouchableOpacity
            disabled={unlink.isPending}
            onPress={handleClose}
            style={{ flex: 1, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: tc.border, alignItems: 'center', justifyContent: 'center', opacity: unlink.isPending ? 0.5 : 1 }}
          >
            <Text className="text-body text-text-secondary">{tCommon('button.cancel')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            disabled={unlink.isPending || !otherIdentity}
            onPress={handleConfirm}
            style={{ flex: 1, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: tc.danger, alignItems: 'center', justifyContent: 'center', opacity: unlink.isPending || !otherIdentity ? 0.5 : 1 }}
          >
            {unlink.isPending ? (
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
