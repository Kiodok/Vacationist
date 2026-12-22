import { useState } from 'react';
import { View, Text, Pressable, Modal, Switch } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { colors, ThemedIcon } from '@vacationist/ui';
import { SwipeToDismiss } from './SwipeToDismiss';
import type { MapsProvider } from '../utils/mapsLauncher';

interface MapsProviderSheetProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (provider: MapsProvider, remember: boolean) => void;
}

export function MapsProviderSheet({ visible, onClose, onSelect }: MapsProviderSheetProps) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation('common');
  const [remember, setRemember] = useState(false);

  const handleClose = () => {
    setRemember(false);
    onClose();
  };

  const handlePick = (provider: MapsProvider) => {
    const shouldRemember = remember;
    setRemember(false);
    onSelect(provider, shouldRemember);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose}>
      <SwipeToDismiss
        onDismiss={handleClose}
        className="bg-surface-elevated rounded-t-lg px-md pt-md max-h-[85%]"
        style={{ paddingBottom: Math.max(insets.bottom, 32) }}
      >
        <View className="items-center mb-md">
          <View className="w-[36px] h-[4px] rounded-full bg-border" />
        </View>

        <View className="flex-row items-center justify-between mb-md">
          <Text className="text-heading-m text-text-primary">{t('maps.chooseApp')}</Text>
          <Pressable onPress={handleClose} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
            <Text className="text-text-secondary text-body">{t('button.cancel')}</Text>
          </Pressable>
        </View>

        <View className="gap-sm">
          <Pressable
            onPress={() => handlePick('apple')}
            className="bg-surface border border-border rounded-md px-md py-md flex-row items-center justify-between"
            style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}
          >
            <View className="flex-row items-center gap-sm">
              <ThemedIcon name="map-outline" size={20} color={colors.primary} />
              <Text className="text-body font-medium text-text-primary">{t('maps.appleMaps')}</Text>
            </View>
            <ThemedIcon name="chevron-forward" size={16} color={colors.textMuted} />
          </Pressable>

          <Pressable
            onPress={() => handlePick('google')}
            className="bg-surface border border-border rounded-md px-md py-md flex-row items-center justify-between"
            style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}
          >
            <View className="flex-row items-center gap-sm">
              <ThemedIcon name="navigate-outline" size={20} color={colors.primary} />
              <Text className="text-body font-medium text-text-primary">{t('maps.googleMaps')}</Text>
            </View>
            <ThemedIcon name="chevron-forward" size={16} color={colors.textMuted} />
          </Pressable>

          <View className="flex-row items-center justify-between pt-sm">
            <Text className="text-body-small text-text-secondary">{t('maps.rememberChoice')}</Text>
            <Switch
              value={remember}
              onValueChange={setRemember}
              trackColor={{ false: colors.border, true: colors.primary }}
            />
          </View>
        </View>
      </SwipeToDismiss>
    </Modal>
  );
}
