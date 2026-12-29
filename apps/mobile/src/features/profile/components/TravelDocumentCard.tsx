import { useState, useEffect } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { TravelDocument } from '@vacationist/types';
import { evaluateStandaloneDocumentExpiry } from '@vacationist/utils';
import { colors , ThemedIcon } from '@vacationist/ui';
import type { IoniconsName } from '@vacationist/ui';

interface TravelDocumentCardProps {
  document: TravelDocument;
  onEdit: () => void;
  onDelete: () => void;
  isDeleting?: boolean;
}

const DOCUMENT_ICONS: Record<string, IoniconsName> = {
  passport: 'book-outline',
  id_card: 'card-outline',
};

function maskNumber(n: string): string {
  if (n.length <= 4) return '****';
  return '****' + n.slice(-4);
}

function expiryColor(severity: 'expired' | 'below_window' | 'during_trip' | null): string {
  if (severity === 'expired' || severity === 'during_trip') return colors.danger;
  if (severity === 'below_window') return colors.warning;
  return colors.textMuted;
}

export function TravelDocumentCard({ document, onEdit, onDelete, isDeleting }: TravelDocumentCardProps) {
  const { t } = useTranslation('profile');
  const { t: tCommon } = useTranslation("common");
  const [revealed, setRevealed] = useState(false);
  // Alert.alert is a no-op on react-native-web — inline confirm instead (see NudgeSheet / ExpenseDocumentsSection).
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const DOCUMENT_LABELS: Record<string, string> = {
    passport: t('docType.passport'),
    id_card: t('docType.idCard'),
  };

  // Auto-hide the document number after 30 seconds to limit exposure on an unattended screen.
  useEffect(() => {
    if (!revealed) return;
    const timer = setTimeout(() => setRevealed(false), 30_000);
    return () => clearTimeout(timer);
  }, [revealed]);

  const docNumber = revealed ? document.document_number : maskNumber(document.document_number);
  const expiryWarning = evaluateStandaloneDocumentExpiry(document);
  const expColor = expiryColor(expiryWarning?.severity ?? null);

  return (
    <View className="bg-surface border border-border rounded-md p-md gap-sm">
      <View className="flex-row items-center justify-between">
        <View className="flex-row items-center gap-sm">
          <ThemedIcon
            name={DOCUMENT_ICONS[document.document_type] ?? 'document-outline'}
            size={20}
            color={colors.primary}
          />
          <Text className="text-body text-text-primary font-semibold">
            {DOCUMENT_LABELS[document.document_type]}
          </Text>
        </View>
        <View className="flex-row gap-sm">
          <Pressable onPress={onEdit} hitSlop={8}>
            <ThemedIcon name="pencil-outline" size={18} color={colors.textSecondary} />
          </Pressable>
          <Pressable onPress={() => setConfirmingDelete(true)} disabled={isDeleting} hitSlop={8}>
            <ThemedIcon name="trash-outline" size={18} color={colors.danger} />
          </Pressable>
        </View>
      </View>

      {confirmingDelete && (
        <View className="bg-background border border-border rounded-sm p-sm gap-sm">
          <Text className="text-body-small text-text-secondary">
            {t('doc.delete.confirm', { type: DOCUMENT_LABELS[document.document_type] })}
          </Text>
          <View className="flex-row justify-end gap-sm">
            <Pressable onPress={() => setConfirmingDelete(false)} className="px-md py-sm rounded-sm bg-surface active:opacity-70">
              <Text className="text-body-small text-text-secondary">{tCommon('button.cancel')}</Text>
            </Pressable>
            <Pressable
              onPress={() => { setConfirmingDelete(false); onDelete(); }}
              disabled={isDeleting}
              className="px-md py-sm rounded-sm bg-danger active:opacity-70"
            >
              <Text className="text-body-small text-white font-semibold">{tCommon('button.delete')}</Text>
            </Pressable>
          </View>
        </View>
      )}

      <View className="gap-xs">
        <View className="flex-row justify-between">
          <Text className="text-body-small text-text-secondary">{t('docField.legalName')}</Text>
          <Text className="text-body-small text-text-primary">{document.full_legal_name}</Text>
        </View>

        <View className="flex-row justify-between items-center">
          <Text className="text-body-small text-text-secondary">{t('docField.documentNo')}</Text>
          <View className="flex-row items-center gap-xs">
            <Text className="text-body-small text-text-primary font-mono">{docNumber}</Text>
            <Pressable onPress={() => setRevealed((v) => !v)} hitSlop={8}>
              <ThemedIcon
                name={revealed ? 'eye-off-outline' : 'eye-outline'}
                size={16}
                color={colors.textSecondary}
              />
            </Pressable>
          </View>
        </View>

        {document.date_of_birth && (
          <View className="flex-row justify-between">
            <Text className="text-body-small text-text-secondary">{t('docField.dateOfBirth')}</Text>
            <Text className="text-body-small text-text-primary">{document.date_of_birth}</Text>
          </View>
        )}

        {(document.nationality || document.issuing_country) && (
          <View className="flex-row justify-between">
            <Text className="text-body-small text-text-secondary">{t('docField.nationality')}</Text>
            <Text className="text-body-small text-text-primary">
              {[document.nationality, document.issuing_country].filter(Boolean).join(' / ')}
            </Text>
          </View>
        )}

        {document.expiry_date && (
          <View className="flex-row justify-between items-center gap-sm">
            <Text className="text-body-small text-text-secondary">{t('docField.expires')}</Text>
            <View className="flex-row items-center gap-xs">
              {expiryWarning && (
                <View
                  className="px-xs py-[2px] rounded-full"
                  style={{
                    backgroundColor: expiryWarning.severity === 'expired' ? `${colors.danger}1F` : `${colors.warning}1F`,
                  }}
                >
                  <Text className="text-label font-medium" style={{ color: expColor }}>
                    {expiryWarning.severity === 'expired'
                      ? t('docExpiry.badgeExpired')
                      : t('docExpiry.badgeSoon', { months: expiryWarning.requiredMonths })}
                  </Text>
                </View>
              )}
              <Text className="text-body-small font-medium" style={{ color: expColor }}>
                {document.expiry_date}
              </Text>
            </View>
          </View>
        )}

        {document.notes && (
          <Text className="text-body-small text-text-muted mt-xs">{document.notes}</Text>
        )}
      </View>
    </View>
  );
}
