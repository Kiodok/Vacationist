import { View, Text, TouchableOpacity, Linking, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { colors, useResolvedTheme } from '@vacationist/ui';
import { useConsentStore } from '../../../stores/consentStore';

// Renders on web.vacationist.app (cookies/pixels + first-party analytics) and Android
// (optional one-time Reddit CAPI sign-up attribution). Never renders on iOS.
const PRIVACY_URL = 'https://vacationist.app/privacy-policy.html';

export function ConsentBanner() {
  const { t } = useTranslation('consent');
  const insets = useSafeAreaInsets();
  const decision = useConsentStore((s) => s.decision);
  const accept = useConsentStore((s) => s.accept);
  const decline = useConsentStore((s) => s.decline);
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';

  const isWeb = Platform.OS === 'web';
  const isAndroid = Platform.OS === 'android';
  if ((!isWeb && !isAndroid) || decision !== null) return null;

  const prefix = isWeb ? 'banner' : 'android';

  return (
    <View
      className="absolute left-0 right-0 bottom-0 bg-surface px-lg py-md"
      style={{
        zIndex: 50,
        borderTopWidth: isColorful ? 2 : 1,
        borderTopColor: colors.border,
        ...(isAndroid ? { paddingBottom: Math.max(insets.bottom, 16) } : {}),
        ...(isWeb ? { boxShadow: '0 -4px 24px rgba(0,0,0,0.25)' } : {}),
      }}
    >
      <View className="max-w-2xl mx-auto w-full flex-row flex-wrap items-center gap-md">
        <View className="flex-1" style={{ minWidth: 240 }}>
          <Text className="text-body font-semibold text-text-primary mb-xs">{t(`${prefix}.title` as 'banner.title')}</Text>
          <Text className="text-body-small text-text-secondary">
            {t(`${prefix}.body` as 'banner.body')}{' '}
            <Text className="text-primary" onPress={() => Linking.openURL(PRIVACY_URL)}>
              {t('banner.privacy')}
            </Text>
          </Text>
        </View>
        <View className="flex-row gap-sm">
          <TouchableOpacity onPress={decline} className="px-lg py-sm rounded-sm bg-surface-elevated">
            <Text className="text-body-small font-semibold text-text-primary">{t(`${prefix}.decline` as 'banner.decline')}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={accept} className="px-lg py-sm rounded-sm bg-primary">
            <Text
              className="text-body-small font-semibold"
              style={{ color: isColorful ? colors.surface : '#ffffff' }}
            >
              {t(`${prefix}.accept` as 'banner.accept')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}
