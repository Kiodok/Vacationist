import { View, Text, Pressable, Modal, TextInput, ScrollView, KeyboardAvoidingView, Keyboard } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { updateRecipeSchema, type UpdateRecipeInput } from '@vacationist/types';
import type { Recipe } from '@vacationist/types';
import { colors, useResolvedTheme } from '@vacationist/ui';
import { SwipeToDismiss } from '../../../components/SwipeToDismiss';
import { SheetScrollArea } from '../../../components/SheetScrollArea';
import { DiscardConfirmBar } from '../../../components/DiscardConfirmBar';
import { useDiscardGuard } from '../../../hooks/useDiscardGuard';

interface EditRecipeSheetProps {
  visible: boolean;
  recipe: Recipe;
  onClose: () => void;
  onSubmit: (input: UpdateRecipeInput) => void;
  isPending: boolean;
}

export function EditRecipeSheet({ visible, recipe, onClose, onSubmit, isPending }: EditRecipeSheetProps) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation('recipes');
  const { t: tCommon } = useTranslation('common');
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';
  const { control, handleSubmit, reset, formState: { errors, isDirty } } = useForm<UpdateRecipeInput>({
    resolver: zodResolver(updateRecipeSchema),
    defaultValues: {
      title: recipe.title,
      description: recipe.description,
      servings: recipe.servings,
    },
  });

  const onValid = (data: UpdateRecipeInput) => {
    Keyboard.dismiss();
    onSubmit(data);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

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
            <Text className="text-heading-m text-text-primary">{t('edit.title')}</Text>
            <Pressable onPress={requestClose} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
              <Text className="text-text-secondary text-body">{tCommon('button.cancel')}</Text>
            </Pressable>
          </View>

          <SheetScrollArea>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <View className="gap-md">
            <View className="gap-xs">
              <Text className="text-label text-text-muted uppercase">{t('field.titleLabel')} *</Text>
              <Controller
                control={control}
                name="title"
                render={({ field: { onChange, onBlur, value } }) => (
                  <TextInput
                    className="bg-surface border border-border rounded-sm px-md py-sm text-text-primary text-body"
                    placeholderTextColor="#5C5C5C"
                    placeholder="Recipe title"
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
              <Text className="text-label text-text-muted uppercase">{t('field.descriptionLabel')}</Text>
              <Controller
                control={control}
                name="description"
                render={({ field: { onChange, onBlur, value } }) => (
                  <TextInput
                    className="bg-surface border border-border rounded-sm px-md py-sm text-text-primary text-body"
                    placeholderTextColor="#5C5C5C"
                    placeholder="Optional notes or instructions"
                    value={value ?? ''}
                    onChangeText={(v) => onChange(v || null)}
                    onBlur={onBlur}
                    maxLength={1000}
                    multiline
                    numberOfLines={3}
                    style={{ textAlignVertical: 'top', minHeight: 80 }}
                  />
                )}
              />
            </View>

            <View className="gap-xs">
              <Text className="text-label text-text-muted uppercase">{t('field.servingsLabel')}</Text>
              <Controller
                control={control}
                name="servings"
                render={({ field: { onChange, value } }) => (
                  <View className="flex-row items-center gap-md">
                    <Pressable
                      onPress={() => onChange(Math.max(1, (value ?? recipe.servings) - 1))}
                      className="w-[40px] h-[40px] rounded-sm bg-surface border border-border items-center justify-center"
                      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
                    >
                      <Text className="text-text-primary text-heading-m">-</Text>
                    </Pressable>
                    <Text className="text-text-primary text-body font-semibold min-w-[32px] text-center">
                      {value ?? recipe.servings}
                    </Text>
                    <Pressable
                      onPress={() => onChange((value ?? recipe.servings) + 1)}
                      className="w-[40px] h-[40px] rounded-sm bg-surface border border-border items-center justify-center"
                      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
                    >
                      <Text className="text-text-primary text-heading-m">+</Text>
                    </Pressable>
                  </View>
                )}
              />
            </View>

            <Pressable
              onPress={() => { void handleSubmit(onValid)(); }}
              disabled={isPending}
              className={`items-center py-sm rounded-md ${isPending ? 'bg-primary/50' : 'bg-primary'}`}
              style={({ pressed }) => ({ minHeight: 48, opacity: pressed ? 0.7 : 1 })}
            >
              <Text className="text-white text-body font-semibold" style={isColorful ? { color: colors.surface } : undefined}>
                {isPending ? tCommon('label.saving') : tCommon('button.save')}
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
