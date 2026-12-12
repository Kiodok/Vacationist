import { useState, useEffect } from 'react';
import { View, Text, Pressable, Modal, TextInput } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import type { RecentCollaborator } from '@vacationist/types';
import { colors, ThemedIcon, useResolvedTheme } from '@vacationist/ui';
import { BoundedVirtualList } from '../../../components/BoundedVirtualList';
import { SwipeToDismiss } from '../../../components/SwipeToDismiss';
import { DiscardConfirmBar } from '../../../components/DiscardConfirmBar';
import { useDiscardGuard } from '../../../hooks/useDiscardGuard';
import { sameMembers } from '../../../utils/sheetDirty';
import { MemberAvatar } from './MemberAvatar';

interface RecentCollaboratorsSheetProps {
  visible: boolean;
  onClose: () => void;
  collaborators: RecentCollaborator[];
  selectedUserIds: string[];
  onConfirm: (userIds: string[]) => void;
}

export function RecentCollaboratorsSheet({
  visible,
  onClose,
  collaborators,
  selectedUserIds,
  onConfirm,
}: RecentCollaboratorsSheetProps) {
  const { t } = useTranslation('trips');
  const insets = useSafeAreaInsets();
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';
  const [selected, setSelected] = useState<Set<string>>(new Set(selectedUserIds));
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (visible) {
      setSelected(new Set(selectedUserIds));
      setQuery('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const toggle = (userId: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  const handleConfirm = () => onConfirm([...selected]);
  const handleClose = () => {
    setSelected(new Set(selectedUserIds));
    onClose();
  };

  const hasUnsavedInput = !sameMembers(selected, selectedUserIds);
  const { requestClose, swipeProps, discardConfirmVisible, confirmDiscard, cancelDiscard } =
    useDiscardGuard({ visible, hasUnsavedInput, onClose: handleClose });

  const filtered = query.trim()
    ? collaborators.filter((c) => c.name.toLowerCase().includes(query.trim().toLowerCase()))
    : collaborators;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={requestClose}>
      <SwipeToDismiss
        {...swipeProps}
        className="bg-surface-elevated rounded-t-lg px-md pt-md max-h-[75%]"
        style={{ paddingBottom: Math.max(insets.bottom, 32) + 16 }}
      >
        <View className="items-center mb-md">
          <View className="w-[36px] h-[4px] rounded-full bg-border" />
        </View>

        {discardConfirmVisible ? (
          <DiscardConfirmBar onCancel={cancelDiscard} onDiscard={confirmDiscard} />
        ) : (
          <>
            <View className="flex-row items-center justify-between mb-md">
              <Text className="text-heading-m text-text-primary">{t('invite.recentCollaborators.title')}</Text>
              <Pressable onPress={requestClose} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
                <Text className="text-text-secondary text-body">{t('invite.cancel')}</Text>
              </Pressable>
            </View>

            <View className="bg-surface border border-border rounded-sm px-sm py-xs mb-md flex-row items-center gap-xs">
              <ThemedIcon name="search-outline" size={16} color={colors.textMuted} />
              <TextInput
                className="flex-1 text-body text-text-primary py-xs"
                placeholder={t('invite.recentCollaborators.searchPlaceholder')}
                placeholderTextColor={colors.textMuted}
                value={query}
                onChangeText={setQuery}
                autoCapitalize="none"
              />
            </View>

            {filtered.length === 0 ? (
              <Text className="text-body-small text-text-muted text-center py-lg">
                {t('invite.recentCollaborators.empty')}
              </Text>
            ) : (
              <BoundedVirtualList
                data={filtered}
                keyExtractor={(c) => c.user_id}
                itemHeight={56}
                scrollable
                renderItem={(c) => {
                  const isSelected = selected.has(c.user_id);
                  return (
                    <Pressable
                      onPress={() => toggle(c.user_id)}
                      className={`flex-row items-center px-md py-sm rounded-md border mb-xs ${
                        isSelected ? 'border-primary bg-primary/10' : 'border-border bg-surface'
                      }`}
                      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
                    >
                      <View className={`w-[20px] h-[20px] rounded-sm border-2 items-center justify-center mr-md ${
                        isSelected ? 'bg-primary border-primary' : 'border-border'
                      }`}>
                        {isSelected && <ThemedIcon name="checkmark" size={14} color={isColorful ? colors.surface : '#FFFFFF'} />}
                      </View>
                      <View className="mr-sm">
                        <MemberAvatar name={c.name} avatarUrl={c.avatar_url} size="sm" />
                      </View>
                      <Text className="text-body text-text-primary flex-1">{c.name}</Text>
                    </Pressable>
                  );
                }}
              />
            )}

            <Pressable
              onPress={handleConfirm}
              className="items-center py-sm rounded-md mt-md bg-primary"
              style={({ pressed }) => ({ minHeight: 48, opacity: pressed ? 0.7 : 1 })}
            >
              <Text className="text-body font-semibold" style={{ color: isColorful ? colors.surface : '#FFFFFF' }}>
                {t('invite.confirmSelection', { count: selected.size })}
              </Text>
            </Pressable>
          </>
        )}
      </SwipeToDismiss>
    </Modal>
  );
}
