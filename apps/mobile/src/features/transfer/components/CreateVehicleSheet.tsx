import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View, Text, Pressable, Modal, TextInput, ScrollView, KeyboardAvoidingView, Keyboard } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { createTransferVehicleSchema, type CreateTransferVehicleInput } from '@vacationist/types';
import { colors, useResolvedTheme } from '@vacationist/ui';
import { SwipeToDismiss } from '../../../components/SwipeToDismiss';
import { SheetScrollArea } from '../../../components/SheetScrollArea';
import { DiscardConfirmBar } from '../../../components/DiscardConfirmBar';
import { useDiscardGuard } from '../../../hooks/useDiscardGuard';

type DirectionMode = 'both' | 'outbound' | 'return';

const DIRECTION_ORDER: DirectionMode[] = ['both', 'outbound', 'return'];

interface CreateVehicleSheetProps {
  visible: boolean;
  onClose: () => void;
  onSubmit: (input: CreateTransferVehicleInput) => void;
  isPending: boolean;
}

export function CreateVehicleSheet({ visible, onClose, onSubmit, isPending }: CreateVehicleSheetProps) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation('transfer');
  const { t: tCommon } = useTranslation('common');
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';
  const [directionMode, setDirectionMode] = useState<DirectionMode>('both');

  const { control, handleSubmit, reset, formState: { errors, isDirty } } = useForm<Omit<CreateTransferVehicleInput, 'direction'>>({
    resolver: zodResolver(createTransferVehicleSchema.omit({ direction: true })),
    defaultValues: { title: '' },
  });

  const onValid = (data: Omit<CreateTransferVehicleInput, 'direction'>) => {
    Keyboard.dismiss();
    const direction = directionMode === 'both' ? 'outbound-return' : directionMode;
    onSubmit({ ...data, direction });
    reset({ title: '' });
    setDirectionMode('both');
  };

  const handleClose = () => {
    reset({ title: '' });
    setDirectionMode('both');
    onClose();
  };

  // directionMode isn't registered with RHF (direction is omitted from this schema and submitted
  // separately in onValid), so a direction change alone wouldn't otherwise mark the form dirty.
  const hasUnsavedInput = isDirty || directionMode !== 'both';
  const { requestClose, swipeProps, discardConfirmVisible, confirmDiscard, cancelDiscard } =
    useDiscardGuard({ visible, hasUnsavedInput, onClose: handleClose });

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
              <Text className="text-heading-m text-text-primary">{t('vehicle.create.title')}</Text>
              <Pressable onPress={requestClose} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
                <Text className="text-text-secondary text-body">{tCommon('button.cancel')}</Text>
              </Pressable>
            </View>

            <SheetScrollArea>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View className="gap-md">
                {/* Title */}
                <View className="gap-xs">
                  <Text className="text-label text-text-muted uppercase">{t('vehicle.field.title')} *</Text>
                  <Controller
                    control={control}
                    name="title"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        className="bg-surface border border-border rounded-sm px-md py-sm text-text-primary text-body"
                        placeholderTextColor="#5C5C5C"
                        placeholder={t('vehicle.placeholder.title')}
                        value={value}
                        onChangeText={onChange}
                        onBlur={onBlur}
                        maxLength={100}
                      />
                    )}
                  />
                  {errors.title && (
                    <Text className="text-danger text-body-small">{errors.title.message}</Text>
                  )}
                </View>

                {/* Direction */}
                <View className="gap-xs">
                  <Text className="text-label text-text-muted uppercase">{t('vehicle.field.direction')} *</Text>
                  <View className="flex-row gap-sm">
                    {DIRECTION_ORDER.map((dir) => (
                      <Pressable
                        key={dir}
                        onPress={() => setDirectionMode(dir)}
                        className={`flex-1 items-center py-sm rounded-sm border ${
                          directionMode === dir ? 'bg-primary border-primary' : 'bg-surface border-border'
                        }`}
                        style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
                      >
                        <Text className={`text-body-small font-medium ${directionMode === dir ? 'text-white' : 'text-text-secondary'}`}>
                          {dir === 'both' ? t('vehicle.direction.both') : dir === 'outbound' ? t('vehicle.direction.outbound') : t('vehicle.direction.return')}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>

                {/* Notes */}
                <View className="gap-xs">
                  <Text className="text-label text-text-muted uppercase">{t('vehicle.field.notes')}</Text>
                  <Controller
                    control={control}
                    name="notes"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        className="bg-surface border border-border rounded-sm px-md py-sm text-text-primary text-body"
                        placeholderTextColor="#5C5C5C"
                        placeholder={t('vehicle.placeholder.notes')}
                        value={value ?? ''}
                        onChangeText={onChange}
                        onBlur={onBlur}
                        multiline
                        numberOfLines={2}
                        maxLength={500}
                        style={{ minHeight: 60, textAlignVertical: 'top' }}
                      />
                    )}
                  />
                </View>

                <Pressable
                  onPress={() => { void handleSubmit(onValid)(); }}
                  disabled={isPending}
                  className={`items-center py-sm rounded-md mt-sm ${isPending ? 'bg-primary/50' : 'bg-primary'}`}
                  style={({ pressed }) => ({ minHeight: 48, opacity: pressed ? 0.7 : 1 })}
                >
                  <Text className="text-white text-body font-semibold" style={isColorful ? { color: colors.surface } : undefined}>
                    {isPending ? t('vehicle.create.adding') : t('vehicle.create.submit')}
                  </Text>
                </Pressable>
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
