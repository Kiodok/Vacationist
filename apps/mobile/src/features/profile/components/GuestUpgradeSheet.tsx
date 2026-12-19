import { useEffect, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  View,
  Text,
  Pressable,
  Modal,
  Platform,
  TextInput,
  KeyboardAvoidingView,
  ActivityIndicator,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { colors, ThemedIcon } from '@vacationist/ui';
import { GoogleAuthButton } from '../../auth/components/GoogleAuthButton';
import { AppleAuthButton } from '../../auth/components/AppleAuthButton';
import { useGuestUpgrade } from '../../auth/hooks/useGuestUpgrade';
import { useCaptchaToken } from '../../auth/hooks/useCaptchaToken';
import { TurnstileWidget } from '../../auth/components/TurnstileWidget';
import { isGuest } from '@vacationist/types';
import { useAuthStore } from '../../../stores/authStore';
import { savePostAuthRedirect } from '../../roadmap/utils/postAuthRedirect';
import { SwipeToDismiss } from '../../../components/SwipeToDismiss';

interface GuestUpgradeSheetProps {
  visible: boolean;
  onClose: () => void;
  /** Optional web return path (restricted to `/roadmap*`) restored after OAuth/Magic Link. */
  postAuthRedirect?: string;
}

export function GuestUpgradeSheet({ visible, onClose, postAuthRedirect }: GuestUpgradeSheetProps) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation('profile');
  const { t: tCommon } = useTranslation('common');
  const user = useAuthStore((s) => s.user);
  const [email, setEmail] = useState('');
  const captcha = useCaptchaToken();
  const { upgradeWithGoogle, upgradeWithApple, upgradeWithMagicLink, isPending, error, magicLinkSent, clearError } =
    useGuestUpgrade();

  useEffect(() => {
    if (visible && user && !isGuest(user)) {
      setEmail('');
      clearError();
      captcha.consumeToken();
      onClose();
    }
  }, [visible, user, clearError, captcha, onClose]);

  function handleClose() {
    setEmail('');
    clearError();
    captcha.consumeToken();
    onClose();
  }

  async function handleGoogleUpgrade() {
    if (Platform.OS === 'web') {
      if (postAuthRedirect) savePostAuthRedirect(postAuthRedirect);
      await upgradeWithGoogle();
      return;
    }
    const captchaToken = await captcha.getToken();
    if (!captchaToken) return;
    try {
      await upgradeWithGoogle(captchaToken);
    } finally {
      captcha.consumeToken();
    }
  }

  async function handleAppleUpgrade() {
    const captchaToken = await captcha.getToken();
    if (!captchaToken) return;
    try {
      await upgradeWithApple(captchaToken);
    } finally {
      captcha.consumeToken();
    }
  }

  // No captchaToken here: linkGuestWithMagicLink calls Supabase's PUT /user
  // (updateUser), which has no captcha support in auth-js at all — see
  // packages/api/src/auth.ts. The Turnstile widget below still mounts for
  // this screen (UI consistency with the Google path), but this submit never
  // waits on it — doing so would open a browser fallback for a token that is
  // never actually verified.
  async function handleMagicLink() {
    const trimmed = email.trim().toLowerCase();
    if (!trimmed) return;
    if (Platform.OS === 'web' && postAuthRedirect) {
      savePostAuthRedirect(postAuthRedirect);
    }
    await upgradeWithMagicLink(trimmed);
  }

  const magicLinkDisabled = isPending || !email.trim();

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose}>
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <SwipeToDismiss
          onDismiss={handleClose}
          className="bg-surface-elevated rounded-t-lg px-md pt-md"
          style={{
            paddingBottom: Math.max(insets.bottom, 32) + 16,
            ...(Platform.OS === 'web' ? { maxWidth: 520, width: '100%', alignSelf: 'center' } : {}),
          }}
        >
            {/* Drag handle */}
            <View className="items-center mb-md">
              <View className="w-[36px] h-[4px] rounded-full bg-border" />
            </View>

            {/* Header */}
            <View className="flex-row items-center justify-between mb-lg">
              <Text className="text-heading-m text-text-primary font-semibold">
                {t('guest.sheet.title')}
              </Text>
              <Pressable onPress={handleClose} hitSlop={12}>
                <Text className="text-body text-text-secondary">{tCommon('button.cancel')}</Text>
              </Pressable>
            </View>

            {/* Subtitle */}
            <Text className="text-body-small text-text-muted mb-lg">
              {t('guest.sheet.subtitle')}
            </Text>

            {magicLinkSent ? (
              <View className="items-center gap-md py-lg">
                <ThemedIcon name="mail-outline" size={40} color={colors.primary} />
                <Text className="text-body text-text-primary font-semibold text-center">
                  {t('guest.sheet.sent')}
                </Text>
                <Text className="text-body-small text-text-muted text-center">
                  {t('guest.sheet.sentInstruction')}
                </Text>
                <Pressable onPress={handleClose} className="mt-sm">
                  <Text className="text-body text-text-secondary">{t('guest.sheet.close')}</Text>
                </Pressable>
              </View>
            ) : (
              <View className="gap-md">
                {Platform.OS === 'ios' && (
                  <AppleAuthButton
                    onPress={handleAppleUpgrade}
                    loading={isPending}
                    disabled={isPending || captcha.verifying}
                  />
                )}

                <GoogleAuthButton
                  onPress={handleGoogleUpgrade}
                  loading={isPending}
                  disabled={isPending || captcha.verifying}
                />

                <View className="flex-row items-center gap-md">
                  <View className="flex-1 h-[1px] bg-border" />
                  <Text className="text-body-small text-text-muted">{t('guest.sheet.or')}</Text>
                  <View className="flex-1 h-[1px] bg-border" />
                </View>

                {/* Magic link email input */}
                <TextInput
                  className="bg-surface border border-border rounded-sm px-md min-h-[44px] text-body text-text-primary"
                  value={email}
                  onChangeText={setEmail}
                  placeholder={t('guest.sheet.emailPlaceholder')}
                  placeholderTextColor={colors.textMuted}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoComplete="email"
                  returnKeyType="go"
                  onSubmitEditing={handleMagicLink}
                  editable={!isPending}
                />

                <Pressable
                  onPress={handleMagicLink}
                  disabled={magicLinkDisabled}
                  className={`min-h-[48px] rounded-sm items-center justify-center border border-border ${
                    magicLinkDisabled ? 'opacity-50' : ''
                  }`}
                >
                  {isPending ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : (
                    <Text className="text-body text-text-primary font-semibold">
                      {t('guest.sheet.sendLink')}
                    </Text>
                  )}
                </Pressable>

                <TurnstileWidget {...captcha.widgetProps} />

                {captcha.verifying && (
                  <Text className="text-body-small text-text-muted text-center">
                    {tCommon('captcha.verifying')}
                  </Text>
                )}

                {captcha.error && (
                  <Text className="text-body-small text-danger text-center">
                    {tCommon('captcha.error')}
                  </Text>
                )}

                {/* Auth error from hook */}
                {error && (
                  <Text className="text-body-small text-danger text-center">{error}</Text>
                )}
              </View>
            )}
          </SwipeToDismiss>
      </KeyboardAvoidingView>
    </Modal>
  );
}
