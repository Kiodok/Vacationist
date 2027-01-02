import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View, Text, Pressable, Modal, TextInput, ScrollView, KeyboardAvoidingView, Keyboard, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { updateTripNoteSchema, type UpdateTripNoteInput, type TripNote } from '@vacationist/types';
import { colors, ThemedIcon, useResolvedTheme, useThemeColors } from '@vacationist/ui';
import { SwipeToDismiss } from '../../../components/SwipeToDismiss';
import { SheetScrollArea } from '../../../components/SheetScrollArea';
import { DiscardConfirmBar } from '../../../components/DiscardConfirmBar';
import { useDiscardGuard } from '../../../hooks/useDiscardGuard';

interface EditNoteSheetProps {
  visible: boolean;
  note: TripNote;
  canDelete: boolean;
  onClose: () => void;
  onSubmit: (input: UpdateTripNoteInput) => void;
  onDelete: () => void;
  isUpdatePending: boolean;
  isDeletePending: boolean;
}

export function EditNoteSheet({
  visible,
  note,
  canDelete,
  onClose,
  onSubmit,
  onDelete,
  isUpdatePending,
  isDeletePending,
}: EditNoteSheetProps) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation('notes');
  const { t: tCommon } = useTranslation('common');
  const theme = useResolvedTheme();
  const tc = useThemeColors();
  const isColorful = theme === 'colorful';
  const [confirmDelete, setConfirmDelete] = useState(false);

  const { control, handleSubmit, reset, formState: { errors, isDirty } } = useForm<UpdateTripNoteInput>({
    resolver: zodResolver(updateTripNoteSchema),
    defaultValues: {
      title: note.title,
      description: note.description,
    },
  });

  const onValid = (data: UpdateTripNoteInput) => {
    Keyboard.dismiss();
    onSubmit(data);
  };

  const handleClose = () => {
    setConfirmDelete(false);
    reset();
    onClose();
  };

  // confirmDelete is a presentational toggle (which inline UI is showing), not unsaved content.
  const { requestClose, swipeProps, discardConfirmVisible, confirmDiscard, cancelDiscard } =
    useDiscardGuard({ visible, hasUnsavedInput: isDirty, onClose: handleClose });

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={requestClose}>
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <SwipeToDismiss
          {...swipeProps}
          className="bg-surface-elevated rounded-t-lg px-md pt-md max-h-[85%]"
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
              <Text className="text-heading-m text-text-primary">Edit Note</Text>
              <Pressable onPress={requestClose} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
                <Text className="text-text-secondary text-body">{tCommon('button.cancel')}</Text>
              </Pressable>
            </View>

            <SheetScrollArea>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View className="gap-md">
                <View className="gap-xs">
                  <Text className="text-label text-text-muted uppercase">Title *</Text>
                  <Controller
                    control={control}
                    name="title"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        className="bg-surface border border-border rounded-sm px-md py-sm text-text-primary text-body"
                        placeholderTextColor={tc.textMuted}
                        placeholder="Note title"
                        value={value ?? ''}
                        onChangeText={onChange}
                        onBlur={onBlur}
                        maxLength={100}
                        autoFocus
                      />
                    )}
                  />
                  {errors.title && (
                    <Text className="text-danger text-body-small">{errors.title.message}</Text>
                  )}
                </View>

                <View className="gap-xs">
                  <Text className="text-label text-text-muted uppercase">Description</Text>
                  <Controller
                    control={control}
                    name="description"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        className="bg-surface border border-border rounded-sm px-md py-sm text-text-primary text-body"
                        placeholderTextColor={tc.textMuted}
                        placeholder="Add details, links, or anything useful…"
                        value={value ?? ''}
                        onChangeText={(v) => onChange(v || null)}
                        onBlur={onBlur}
                        maxLength={1000}
                        multiline
                        numberOfLines={5}
                        style={{ textAlignVertical: 'top', minHeight: 120 }}
                      />
                    )}
                  />
                </View>

                <Pressable
                  onPress={() => { void handleSubmit(onValid)(); }}
                  disabled={isUpdatePending}
                  className={`items-center py-sm rounded-md ${isUpdatePending ? 'bg-primary/50' : 'bg-primary'}`}
                  style={({ pressed }) => ({ minHeight: 48, opacity: pressed ? 0.7 : 1 })}
                >
                  <Text className="text-white text-body font-semibold" style={isColorful ? { color: colors.surface } : undefined}>
                    {isUpdatePending ? tCommon('label.saving') : tCommon('button.save')}
                  </Text>
                </Pressable>

                {canDelete && !confirmDelete && (
                  <Pressable
                    onPress={() => setConfirmDelete(true)}
                    className="flex-row items-center justify-center gap-xs py-sm"
                    style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
                  >
                    <ThemedIcon name="trash-outline" size={16} color={colors.danger} />
                    <Text className="text-danger text-body-small font-semibold">Delete note</Text>
                  </Pressable>
                )}

                {canDelete && confirmDelete && (
                  <View className="rounded-md border border-danger p-md gap-sm">
                    <Text className="text-body-small text-text-secondary text-center">
                      Delete this note? This cannot be undone.
                    </Text>
                    <View className="flex-row gap-sm">
                      <Pressable
                        onPress={() => setConfirmDelete(false)}
                        className="flex-1 min-h-[44px] rounded-md border border-border items-center justify-center"
                        disabled={isDeletePending}
                      >
                        <Text className="text-body text-text-secondary">{tCommon('button.cancel')}</Text>
                      </Pressable>
                      <Pressable
                        onPress={onDelete}
                        className="flex-1 min-h-[44px] rounded-md bg-danger items-center justify-center"
                        disabled={isDeletePending}
                      >
                        {isDeletePending ? (
                          <ActivityIndicator size="small" color={tc.surface} />
                        ) : (
                          <Text className="text-body text-white font-semibold">Delete</Text>
                        )}
                      </Pressable>
                    </View>
                  </View>
                )}
              </View>
            </ScrollView>
            </SheetScrollArea>
            </>
            )}
          </SwipeToDismiss>
      </KeyboardAvoidingView>
    </Modal>
  );
}
