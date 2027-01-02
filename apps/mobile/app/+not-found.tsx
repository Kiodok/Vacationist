import { Stack, Link } from 'expo-router';
import { Platform, View, Text, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useThemeColors, useResolvedTheme } from '@vacationist/ui';

export default function NotFoundScreen() {
  const { t } = useTranslation('common');
  const tc = useThemeColors();
  const isColorful = useResolvedTheme() === 'colorful';

  return (
    <>
      <Stack.Screen options={{ title: 'Not Found' }} />
      <View style={[styles.container, { backgroundColor: tc.background }]}>
        <Text style={[styles.title, { color: tc.textPrimary }]}>{t('notFound.title')}</Text>
        <Link
          href="/"
          style={[
            styles.link,
            isColorful
              ? {
                  backgroundColor: tc.surface,
                  borderColor: tc.primary,
                  borderWidth: 2,
                  borderRadius: 12,
                  paddingHorizontal: 20,
                  paddingVertical: 12,
                  ...(Platform.OS === 'web' ? { boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } : {}),
                }
              : undefined,
          ]}
        >
          <Text style={[styles.linkText, { color: isColorful ? tc.textPrimary : tc.primary }]}>
            {t('notFound.link')}
          </Text>
        </Link>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
  },
  link: {
    marginTop: 16,
    paddingVertical: 12,
  },
  linkText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
