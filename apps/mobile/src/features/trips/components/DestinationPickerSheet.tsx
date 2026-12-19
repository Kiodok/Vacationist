import { useState, useEffect, useMemo } from 'react';
import { View, Text, Pressable, Modal, TextInput, ScrollView, KeyboardAvoidingView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import {
  countryCodeToFlag,
  formatDestinationLabel,
  searchDestinations,
  slugifyDestination,
  type DestinationItem,
} from '@vacationist/utils';
import { ThemedIcon, useThemeColors } from '@vacationist/ui';
import { SheetScrollArea } from '../../../components/SheetScrollArea';
import { SwipeToDismiss } from '../../../components/SwipeToDismiss';

export interface DestinationSelection {
  destination_name: string | null;
  destination_slug: string | null;
  destination_country_code: string | null;
}

interface DestinationPickerSheetProps {
  visible: boolean;
  onClose: () => void;
  selectedSlug: string | null;
  onSelect: (selection: DestinationSelection) => void;
}

export function DestinationPickerSheet({
  visible,
  onClose,
  selectedSlug,
  onSelect,
}: DestinationPickerSheetProps) {
  const { t, i18n } = useTranslation('trips');
  const insets = useSafeAreaInsets();
  const tc = useThemeColors();
  const [query, setQuery] = useState('');

  const locale: 'en' | 'de' = i18n.language?.startsWith('de') ? 'de' : 'en';

  useEffect(() => {
    if (visible) {
      setQuery('');
    }
  }, [visible]);

  const trimmedQuery = query.trim();

  const results = useMemo(
    () => searchDestinations(trimmedQuery, locale, 40),
    [trimmedQuery, locale],
  );

  const showCustomOption = useMemo(() => {
    if (trimmedQuery.length < 2) return false;
    const lowered = trimmedQuery.toLowerCase();
    return !results.some(
      (item) =>
        item.en.toLowerCase() === lowered ||
        item.de.toLowerCase() === lowered ||
        formatDestinationLabel(item, locale).toLowerCase() === lowered,
    );
  }, [trimmedQuery, results, locale]);

  function handleClose() {
    setQuery('');
    onClose();
  }

  function handlePickItem(item: DestinationItem) {
    onSelect({
      destination_name: formatDestinationLabel(item, locale),
      destination_slug: item.slug,
      destination_country_code: item.countryCode,
    });
    handleClose();
  }

  function handlePickCustom() {
    const slug = slugifyDestination(trimmedQuery);
    onSelect({
      destination_name: trimmedQuery,
      destination_slug: slug || null,
      destination_country_code: null,
    });
    handleClose();
  }

  function getTypeLabel(type: DestinationItem['type']): string {
    switch (type) {
      case 'country': return t('destination.type.country');
      case 'region': return t('destination.type.region');
      case 'city': return t('destination.type.city');
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose}>
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <SwipeToDismiss
          onDismiss={handleClose}
          className="bg-surface-elevated rounded-t-lg px-md pt-md max-h-[85%]"
          style={{ paddingBottom: Math.max(insets.bottom, 32) + 16 }}
        >
        <View className="items-center mb-md">
          <View className="w-[36px] h-[4px] rounded-full bg-border" />
        </View>

        <View className="flex-row items-center justify-between mb-md">
          <Text className="text-heading-m text-text-primary">{t('destination.sheetTitle')}</Text>
          <Pressable onPress={handleClose} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
            <Text className="text-text-secondary text-body">{t('invite.cancel')}</Text>
          </Pressable>
        </View>

        <View className="bg-surface border border-border rounded-sm px-sm py-xs mb-md flex-row items-center gap-xs">
          <ThemedIcon name="search-outline" size={16} color={tc.textMuted} />
          <TextInput
            className="flex-1 text-body text-text-primary py-xs"
            placeholder={t('destination.searchPlaceholder')}
            placeholderTextColor={tc.textMuted}
            value={query}
            onChangeText={setQuery}
            autoCapitalize="words"
            autoCorrect={false}
          />
          {query.length > 0 ? (
            <Pressable
              onPress={() => setQuery('')}
              hitSlop={8}
              style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
            >
              <ThemedIcon name="close-circle" size={18} color={tc.textMuted} />
            </Pressable>
          ) : null}
        </View>

        {!trimmedQuery ? (
          <Text className="text-label text-text-muted uppercase px-xs pb-xs">
            {t('destination.popular')}
          </Text>
        ) : null}
        {showCustomOption ? (
          <Pressable
            onPress={handlePickCustom}
            className="flex-row items-center gap-sm px-md py-sm rounded-sm bg-surface border border-border mb-xs"
            style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
          >
            <ThemedIcon name="add-circle-outline" size={20} color={tc.primary} />
            <Text className="text-body text-text-primary font-medium flex-1" numberOfLines={1}>
              {t('destination.useCustom', { name: trimmedQuery })}
            </Text>
          </Pressable>
        ) : null}

        <SheetScrollArea>
          <ScrollView
            style={{ minHeight: 240, maxHeight: 400 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {results.length === 0 ? (
              showCustomOption ? null : (
                <View className="py-lg items-center">
                  <Text className="text-body-small text-text-muted">{t('destination.empty')}</Text>
                </View>
              )
            ) : (
              results.map((item) => {
                const flag = countryCodeToFlag(item.countryCode);
                const name = locale === 'de' ? item.de : item.en;
                const subtitle =
                  item.type === 'country'
                    ? undefined
                    : locale === 'de'
                      ? item.subtitleDe
                      : item.subtitleEn;
                const isSelected = item.slug === selectedSlug;
                return (
                  <Pressable
                    key={item.slug}
                    onPress={() => handlePickItem(item)}
                    className="flex-row items-center gap-sm px-sm py-sm rounded-sm"
                    style={({ pressed }) => ({
                      opacity: pressed ? 0.7 : 1,
                      backgroundColor: isSelected ? `${tc.primary}1F` : 'transparent',
                    })}
                  >
                    <Text className="text-heading-m w-[28px] text-center">{flag}</Text>
                    <View className="flex-1">
                      <Text
                        className={`text-body ${isSelected ? 'text-primary font-semibold' : 'text-text-primary'}`}
                        numberOfLines={1}
                      >
                        {name}
                      </Text>
                      {subtitle ? (
                        <Text className="text-body-small text-text-secondary" numberOfLines={1}>
                          {subtitle}
                        </Text>
                      ) : null}
                    </View>
                    <View className="bg-surface border border-border rounded-full px-sm py-[2px]">
                      <Text className="text-label text-text-muted">
                        {getTypeLabel(item.type)}
                      </Text>
                    </View>
                    {isSelected ? (
                      <ThemedIcon name="checkmark" size={18} color={tc.primary} />
                    ) : null}
                  </Pressable>
                );
              })
            )}
          </ScrollView>
        </SheetScrollArea>
        </SwipeToDismiss>
      </KeyboardAvoidingView>
    </Modal>
  );
}
