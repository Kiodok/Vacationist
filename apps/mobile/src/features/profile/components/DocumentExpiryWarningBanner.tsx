import { View, Text, Pressable, Platform } from 'react-native';
import { useTranslation } from 'react-i18next';
import { evaluateDocumentExpiryForTrip } from '@vacationist/utils';
import { ThemedIcon, useResolvedTheme, useThemeColors } from '@vacationist/ui';
import { useTravelDocumentExpirySummary } from '../hooks/useTravelDocuments';

interface DocumentExpiryWarningBannerProps {
  tripStartDate: string | null;
  tripEndDate: string | null;
  onPressOpenProfile: () => void;
}

/**
 * Private, self-only warning banner rendered on Trip Overview when one of the
 * signed-in user's saved travel documents expires before/during the trip or
 * falls below the standard validity window (6 months passport, 3 months ID).
 * Uses the metadata-only summary RPC so no biometric unlock is required.
 */
export function DocumentExpiryWarningBanner({
  tripStartDate,
  tripEndDate,
  onPressOpenProfile,
}: Readonly<DocumentExpiryWarningBannerProps>) {
  const { t } = useTranslation('profile');
  const tc = useThemeColors();
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';
  const { data: summaries = [] } = useTravelDocumentExpirySummary(Boolean(tripStartDate));

  if (!tripStartDate || summaries.length === 0) return null;

  const warnings = summaries
    .map((doc) =>
      evaluateDocumentExpiryForTrip(doc, {
        start_date: tripStartDate,
        end_date: tripEndDate,
      }),
    )
    .filter((w): w is NonNullable<typeof w> => w !== null);

  if (warnings.length === 0) return null;

  const hasSevere = warnings.some((w) => w.severity === 'expired' || w.severity === 'during_trip');
  const accentColor = hasSevere ? tc.danger : tc.warning;

  return (
    <Pressable
      onPress={onPressOpenProfile}
      className="bg-surface rounded-md p-md gap-xs"
      style={({ pressed }) => ({
        opacity: pressed ? 0.85 : 1,
        borderWidth: isColorful ? 2 : 1,
        borderColor: accentColor,
        ...(isColorful && Platform.OS === 'web' ? { boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } : {}),
      })}
    >
      <View className="flex-row items-start gap-sm">
        <ThemedIcon
          name={hasSevere ? 'alert-circle-outline' : 'id-card-outline'}
          size={20}
          color={accentColor}
        />
        <View className="flex-1 gap-xs">
          <Text className="text-body font-semibold text-text-primary">
            {t('docExpiry.bannerTitle')}
          </Text>
          {warnings.map((warning) => {
            const docLabel =
              warning.documentType === 'passport' ? t('docType.passport') : t('docType.idCard');
            const messageKey =
              warning.severity === 'expired'
                ? 'docExpiry.tripExpired'
                : warning.severity === 'during_trip'
                  ? 'docExpiry.tripDuring'
                  : 'docExpiry.tripWindow';
            return (
              <Text key={warning.documentId} className="text-body-small text-text-secondary">
                {t(messageKey, {
                  doc: docLabel,
                  date: warning.expiryDate,
                  months: warning.requiredMonths,
                })}
              </Text>
            );
          })}
          <Text className="text-body-small font-semibold text-primary mt-xs">
            {t('docExpiry.bannerAction')}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}
