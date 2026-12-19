import { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';
import { countryCodeToFlag } from '@vacationist/utils';
import { ThemedIcon, useThemeColors } from '@vacationist/ui';
import { DestinationPickerSheet, type DestinationSelection } from './DestinationPickerSheet';

interface DestinationFieldProps {
  value: {
    name: string | null;
    slug: string | null;
    countryCode: string | null;
  };
  onChange: (next: DestinationSelection) => void;
  labelClassName?: string;
}

export function DestinationField({
  value,
  onChange,
  labelClassName = 'text-label text-text-secondary uppercase',
}: DestinationFieldProps) {
  const { t } = useTranslation('trips');
  const tc = useThemeColors();
  const [sheetVisible, setSheetVisible] = useState(false);

  const flag = countryCodeToFlag(value.countryCode);

  function handleClear() {
    onChange({
      destination_name: null,
      destination_slug: null,
      destination_country_code: null,
    });
  }

  return (
    <View className="gap-xs">
      <Text className={labelClassName}>{t('field.destination')}</Text>
      <Pressable
        onPress={() => setSheetVisible(true)}
        className="bg-surface border border-border rounded-sm px-md flex-row items-center justify-between min-h-[48px] gap-sm"
        style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
      >
        <View className="flex-row items-center gap-sm flex-1">
          {flag ? (
            <Text className="text-body">{flag}</Text>
          ) : (
            <ThemedIcon
              name="location-outline"
              size={18}
              color={value.name ? tc.primary : tc.textMuted}
            />
          )}
          <Text
            className={`text-body flex-1 ${value.name ? 'text-text-primary' : 'text-text-muted'}`}
            numberOfLines={1}
          >
            {value.name ?? t('field.destinationPlaceholder')}
          </Text>
        </View>

        <View className="flex-row items-center gap-xs">
          {value.name ? (
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                handleClear();
              }}
              hitSlop={8}
              style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
            >
              <ThemedIcon name="close-circle" size={18} color={tc.textMuted} />
            </Pressable>
          ) : null}
          <ThemedIcon name="chevron-down" size={16} color={tc.textSecondary} />
        </View>
      </Pressable>

      <DestinationPickerSheet
        visible={sheetVisible}
        onClose={() => setSheetVisible(false)}
        selectedSlug={value.slug}
        onSelect={onChange}
      />
    </View>
  );
}
