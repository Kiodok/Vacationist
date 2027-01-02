import { Platform, View, Text, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TurnstileWidget } from '../../src/features/auth/components/TurnstileWidget';
import { isAllowedCaptchaRedirectUri } from '../../src/features/auth/utils/captchaRedirect';

const WATCHDOG_MS = 12000;

export default function CaptchaRedirectScreen() {
  const { t } = useTranslation('auth');
  const { redirect_uri: redirectUri } = useLocalSearchParams<{ redirect_uri?: string }>();
  const validRedirectUri =
    redirectUri && isAllowedCaptchaRedirectUri(redirectUri, __DEV__) ? redirectUri.trim() : null;
  const [status, setStatus] = useState<'pending' | 'stalled' | 'error'>('pending');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!validRedirectUri || status !== 'pending') return;
    const timer = setTimeout(() => setStatus('stalled'), WATCHDOG_MS);
    return () => clearTimeout(timer);
  }, [validRedirectUri, status, attempt]);

  function handleToken(token: string) {
    if (Platform.OS !== 'web' || !validRedirectUri) return;
    // Re-validate right before navigating as defense in depth.
    if (!isAllowedCaptchaRedirectUri(validRedirectUri, __DEV__)) return;
    const separator = validRedirectUri.includes('?') ? '&' : '?';
    window.location.href = `${validRedirectUri}${separator}turnstile_token=${encodeURIComponent(token)}`;
  }

  function handleRetry() {
    setStatus('pending');
    setAttempt((a) => a + 1);
  }

  return (
    <SafeAreaView className="flex-1 bg-background justify-center items-center px-lg">
      <View className="items-center gap-lg">
        <Text className="text-body text-text-primary text-center">
          {!validRedirectUri
            ? t('captchaRedirect.missingRedirect')
            : status === 'error'
              ? t('captchaRedirect.failed')
              : status === 'stalled'
                ? t('captchaRedirect.stalled')
                : t('captchaRedirect.verifying')}
        </Text>

        {(status === 'stalled' || status === 'error') && validRedirectUri && (
          <Pressable onPress={handleRetry} hitSlop={12}>
            <Text className="text-body text-primary font-semibold">
              {t('captchaRedirect.retry')}
            </Text>
          </Pressable>
        )}

        {validRedirectUri && status !== 'error' && (
          <TurnstileWidget key={attempt} onToken={handleToken} onError={() => setStatus('error')} />
        )}
      </View>
    </SafeAreaView>
  );
}
