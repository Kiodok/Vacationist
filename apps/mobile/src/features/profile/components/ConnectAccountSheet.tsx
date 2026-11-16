import { useEffect } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { View, Text, Pressable, Modal, Platform, KeyboardAvoidingView, ActivityIndicator, TouchableOpacity } from 'react-native';
import { useTranslation } from 'react-i18next';
import { colors, useThemeColors } from '@vacationist/ui';
import dayjs from 'dayjs';
import { GoogleAuthButton } from '../../auth/components/GoogleAuthButton';
import { AppleAuthButton } from '../../auth/components/AppleAuthButton';
import { useLinkExistingAccount } from '../../auth/hooks/useLinkExistingAccount';
import { useCaptchaToken } from '../../auth/hooks/useCaptchaToken';
import { TurnstileWidget } from '../../auth/components/TurnstileWidget';
import { useLinkedIdentities } from '../../auth/hooks/useUnlinkIdentity';
import { useNetworkStatus } from '../../../hooks/useNetworkStatus';
import { SwipeToDismiss } from '../../../components/SwipeToDismiss';

interface ConnectAccountSheetProps {
  visible: boolean;
  // v1.39.11 — when opened from a specific Sign-in Methods row, narrows the sheet to that one
  // provider's native button instead of offering both. Omitted (e.g. legacy callers), it falls
  // back to showing every provider that isn't already linked.
  provider?: 'google' | 'apple';
  onClose: () => void;
  onLinked: () => void;
}

export function ConnectAccountSheet({ visible, provider, onClose, onLinked }: ConnectAccountSheetProps) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation('profile');
  const { t: tCommon } = useTranslation('common');
  const tc = useThemeColors();
  const captcha = useCaptchaToken();
  const { isConnected } = useNetworkStatus();
  const isOnline = isConnected !== false;
  const { data: identities } = useLinkedIdentities();
  const { state, isPending, error, connectWithGoogle, connectWithApple, confirmMerge, cancelMerge, reset } =
    useLinkExistingAccount();

  const linkedProviders = new Set((identities ?? []).map((i) => i.provider));
  const canConnectGoogle = (!provider || provider === 'google') && !linkedProviders.has('google');
  const canConnectApple = (!provider || provider === 'apple') && Platform.OS === 'ios' && !linkedProviders.has('apple');
  // The only realistic way to reach "nothing to connect" is Apple being the sole missing
  // provider on a non-iOS device — Apple Sign-In has no native path outside iOS anywhere in
  // this app. Surface that explicitly rather than rendering an unexplained empty sheet.
  const appleNeedsIphone = Platform.OS !== 'ios' && !linkedProviders.has('apple') && !canConnectGoogle;
  const nothingToConnect = !canConnectGoogle && !canConnectApple;

  useEffect(() => {
    if (state.phase === 'linked') {
      onLinked();
      handleClose();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase]);

  function handleClose() {
    reset();
    captcha.consumeToken();
    onClose();
  }

  async function handleGoogle() {
    const captchaToken = await captcha.getToken();
    if (!captchaToken) return;
    try {
      await connectWithGoogle(captchaToken);
    } finally {
      captcha.consumeToken();
    }
  }

  async function handleApple() {
    const captchaToken = await captcha.getToken();
    if (!captchaToken) return;
    try {
      await connectWithApple(captchaToken);
    } finally {
      captcha.consumeToken();
    }
  }

  async function handleConfirmMerge() {
    const captchaToken = await captcha.getToken();
    if (!captchaToken) return;
    try {
      await confirmMerge(captchaToken);
    } finally {
      captcha.consumeToken();
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose}>
      <KeyboardAvoidingView behavior="padding" className="flex-1">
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
              {state.phase === 'needsMerge' ? t('connectAccount.preview.title') : t('connectAccount.sheet.title')}
            </Text>
            <Pressable onPress={handleClose} hitSlop={12}>
              <Text className="text-body text-text-secondary">{tCommon('button.cancel')}</Text>
            </Pressable>
          </View>

          {state.phase === 'needsMerge' ? (
            <View className="gap-md">
              <Text className="text-body text-text-primary">
                {t('connectAccount.preview.body', { name: state.preview.sourceName, count: state.preview.sourceTripCount })}
              </Text>
              <Text className="text-body-small text-text-muted">
                {dayjs(state.preview.sourceCreatedAt).format('LL')}
              </Text>
              <Text className="text-body text-text-primary">{t('connectAccount.preview.explanation')}</Text>
              <Text className="text-body-small text-warning">{t('connectAccount.preview.docWarning')}</Text>

              <View className="flex-row gap-sm mt-sm">
                <TouchableOpacity
                  disabled={isPending}
                  onPress={cancelMerge}
                  style={{ flex: 1, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: tc.border, alignItems: 'center', justifyContent: 'center', opacity: isPending ? 0.5 : 1 }}
                >
                  <Text className="text-body text-text-secondary">{tCommon('button.cancel')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  disabled={isPending}
                  onPress={handleConfirmMerge}
                  style={{ flex: 1, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: tc.danger, alignItems: 'center', justifyContent: 'center', opacity: isPending ? 0.5 : 1 }}
                >
                  {isPending ? (
                    <ActivityIndicator size="small" color={tc.danger} />
                  ) : (
                    <Text className="text-body text-danger font-semibold">{t('connectAccount.preview.confirm')}</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View className="gap-md">
              <Text className="text-body-small text-text-muted mb-sm">{t('connectAccount.sheet.subtitle')}</Text>

              {!isOnline && (
                <Text className="text-body-small text-warning text-center">{t('connectAccount.sheet.offline')}</Text>
              )}

              {nothingToConnect ? (
                <Text className="text-body-small text-text-muted">
                  {appleNeedsIphone
                    ? t('connectAccount.sheet.appleNeedsIphone')
                    : t('connectAccount.sheet.nothingToConnect')}
                </Text>
              ) : (
                <>
                  {canConnectApple && (
                    <AppleAuthButton onPress={handleApple} loading={isPending} disabled={isPending || captcha.verifying || !isOnline} />
                  )}

                  {canConnectGoogle && (
                    <GoogleAuthButton onPress={handleGoogle} loading={isPending} disabled={isPending || captcha.verifying || !isOnline} />
                  )}

                  <TurnstileWidget {...captcha.widgetProps} />

                  {captcha.verifying && (
                    <Text className="text-body-small text-text-muted text-center">{tCommon('captcha.verifying')}</Text>
                  )}
                  {captcha.error && (
                    <Text className="text-body-small text-danger text-center">{tCommon('captcha.error')}</Text>
                  )}
                  {error && <Text className="text-body-small text-danger text-center">{error}</Text>}
                </>
              )}
            </View>
          )}
        </SwipeToDismiss>
      </KeyboardAvoidingView>
    </Modal>
  );
}
