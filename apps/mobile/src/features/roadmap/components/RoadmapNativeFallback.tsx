import { View, Text, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Button, ThemedIcon, useThemeColors } from '@vacationist/ui';
import { ROADMAP_BASE_URL } from '../utils/roadmapHelpers';

interface RoadmapNativeFallbackProps {
  path?: string;
}

const SAFE_FEATURE_PATH_REGEX = /^\/feature\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function RoadmapNativeFallback({ path = '' }: RoadmapNativeFallbackProps) {
  const { t } = useTranslation('roadmap');
  const tc = useThemeColors();
  const router = useRouter();
  const safePath = SAFE_FEATURE_PATH_REGEX.test(path) ? path : '';

  return (
    <SafeAreaView className="flex-1 bg-background items-center justify-center px-lg">
      <View className="items-center gap-md" style={{ maxWidth: 360 }}>
        <ThemedIcon name="color-wand-outline" size={44} color={tc.primary} />
        <Text className="text-heading-lg text-text-primary text-center">
          {t('nativeFallback.title')}
        </Text>
        <Text className="text-body text-text-secondary text-center">
          {t('nativeFallback.body')}
        </Text>
        <View className="w-full gap-sm mt-sm">
          <Button
            label={t('nativeFallback.openBrowser')}
            onPress={() => {
              void Linking.openURL(`${ROADMAP_BASE_URL}${safePath}`);
            }}
          />
          <Button
            label={t('nativeFallback.back')}
            variant="secondary"
            onPress={() => {
              if (router.canGoBack()) {
                router.back();
              } else {
                router.replace('/(tabs)' as never);
              }
            }}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}
