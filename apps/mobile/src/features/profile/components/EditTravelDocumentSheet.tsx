import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { View, Text, Pressable, Modal, TextInput, ScrollView, KeyboardAvoidingView, Keyboard } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { upsertTravelDocumentSchema, type UpsertTravelDocumentInput } from '@vacationist/types';
import type { TravelDocument } from '@vacationist/types';
import { DateTimePickerField } from '../../../components/DateTimePickerField';
import { colors, useResolvedTheme } from '@vacationist/ui';
import { SwipeToDismiss } from '../../../components/SwipeToDismiss';
import { SheetScrollArea } from '../../../components/SheetScrollArea';
import { DiscardConfirmBar } from '../../../components/DiscardConfirmBar';
import { useDiscardGuard } from '../../../hooks/useDiscardGuard';

const DOCUMENT_LABELS: Record<string, string> = {
  passport: 'Passport',
  id_card: 'ID Card',
};

interface EditTravelDocumentSheetProps {
  visible: boolean;
  onClose: () => void;
  onSubmit: (input: UpsertTravelDocumentInput) => void;
  isPending: boolean;
  document: TravelDocument;
}

export function EditTravelDocumentSheet({
  visible,
  onClose,
  onSubmit,
  isPending,
  document,
}: EditTravelDocumentSheetProps) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation('profile');
  const { t: tCommon } = useTranslation('common');
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';
  const { control, handleSubmit, reset, formState: { errors, isDirty } } = useForm<UpsertTravelDocumentInput>({
    resolver: zodResolver(upsertTravelDocumentSchema),
  });

  useEffect(() => {
    if (visible) {
      reset({
        document_type:   document.document_type,
        full_legal_name: document.full_legal_name,
        document_number: document.document_number,
        date_of_birth:   document.date_of_birth   ?? undefined,
        nationality:     document.nationality     ?? undefined,
        issuing_country: document.issuing_country ?? undefined,
        expiry_date:     document.expiry_date     ?? undefined,
        notes:           document.notes           ?? undefined,
      });
    } else {
      // Clear sensitive form values from memory when the sheet closes.
      reset();
    }
  }, [visible, document]);

  const onValid = (data: UpsertTravelDocumentInput) => {
    Keyboard.dismiss();
    onSubmit(data);
  };

  const handleClose = () => {
    onClose();
  };

  const { requestClose, swipeProps, discardConfirmVisible, confirmDiscard, cancelDiscard } =
    useDiscardGuard({ visible, hasUnsavedInput: isDirty, onClose: handleClose });

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={requestClose}>
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <SwipeToDismiss
          {...swipeProps}
          className="bg-surface-elevated rounded-t-lg px-md pt-md max-h-[90%]"
          style={{ paddingBottom: Math.max(insets.bottom, 32) + 16 }}
        >
            <View className="items-center mb-md">
              <View className="w-[36px] h-[4px] rounded-full bg-border" />
            </View>

            {discardConfirmVisible ? (
              <DiscardConfirmBar onCancel={cancelDiscard} onDiscard={confirmDiscard} />
            ) : (
            <>
            <View className="flex-row items-center justify-between mb-lg">
              <Text className="text-heading-m text-text-primary font-semibold">
                Edit {DOCUMENT_LABELS[document.document_type]}
              </Text>
              <Pressable onPress={requestClose} hitSlop={12}>
                <Text className="text-body text-text-secondary">{tCommon('button.cancel')}</Text>
              </Pressable>
            </View>

            <SheetScrollArea>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <View className="gap-md pb-md">
                {/* Full legal name */}
                <View className="gap-xs">
                  <Text className="text-label text-text-muted uppercase">Full Legal Name *</Text>
                  <Controller
                    control={control}
                    name="full_legal_name"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        className="bg-surface border border-border rounded-sm px-md min-h-[44px] text-body text-text-primary"
                        value={value ?? ''}
                        onChangeText={onChange}
                        onBlur={onBlur}
                        placeholder="As printed on document"
                        placeholderTextColor="#5C5C5C"
                        autoCapitalize="words"
                      />
                    )}
                  />
                  {errors.full_legal_name && (
                    <Text className="text-body-small text-danger">{errors.full_legal_name.message}</Text>
                  )}
                </View>

                {/* Document number */}
                <View className="gap-xs">
                  <Text className="text-label text-text-muted uppercase">Document Number *</Text>
                  <Controller
                    control={control}
                    name="document_number"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        className="bg-surface border border-border rounded-sm px-md min-h-[44px] text-body text-text-primary"
                        value={value ?? ''}
                        onChangeText={onChange}
                        onBlur={onBlur}
                        placeholder="e.g. X1234567"
                        placeholderTextColor="#5C5C5C"
                        autoCapitalize="characters"
                        autoCorrect={false}
                      />
                    )}
                  />
                  {errors.document_number && (
                    <Text className="text-body-small text-danger">{errors.document_number.message}</Text>
                  )}
                </View>

                <Controller
                  control={control}
                  name="date_of_birth"
                  render={({ field: { onChange, value } }) => (
                    <DateTimePickerField
                      label="Date of Birth"
                      value={value ?? null}
                      onChange={onChange}
                      mode="date"
                      placeholder="Select date"
                    />
                  )}
                />

                <View className="gap-xs">
                  <Text className="text-label text-text-muted uppercase">Nationality (ISO code)</Text>
                  <Controller
                    control={control}
                    name="nationality"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        className="bg-surface border border-border rounded-sm px-md min-h-[44px] text-body text-text-primary"
                        value={value ?? ''}
                        onChangeText={(v) => onChange(v.toUpperCase().slice(0, 2))}
                        onBlur={onBlur}
                        placeholder="e.g. DE"
                        placeholderTextColor="#5C5C5C"
                        autoCapitalize="characters"
                        maxLength={2}
                      />
                    )}
                  />
                </View>

                <View className="gap-xs">
                  <Text className="text-label text-text-muted uppercase">Issuing Country (ISO code)</Text>
                  <Controller
                    control={control}
                    name="issuing_country"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        className="bg-surface border border-border rounded-sm px-md min-h-[44px] text-body text-text-primary"
                        value={value ?? ''}
                        onChangeText={(v) => onChange(v.toUpperCase().slice(0, 2))}
                        onBlur={onBlur}
                        placeholder="e.g. DE"
                        placeholderTextColor="#5C5C5C"
                        autoCapitalize="characters"
                        maxLength={2}
                      />
                    )}
                  />
                </View>

                <Controller
                  control={control}
                  name="expiry_date"
                  render={({ field: { onChange, value } }) => (
                    <DateTimePickerField
                      label="Expiry Date"
                      value={value ?? null}
                      onChange={onChange}
                      mode="date"
                      placeholder="Select date"
                    />
                  )}
                />

                <View className="gap-xs">
                  <Text className="text-label text-text-muted uppercase">Notes</Text>
                  <Controller
                    control={control}
                    name="notes"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        className="bg-surface border border-border rounded-sm px-md py-sm text-body text-text-primary"
                        value={value ?? ''}
                        onChangeText={onChange}
                        onBlur={onBlur}
                        placeholder="Optional notes"
                        placeholderTextColor="#5C5C5C"
                        multiline
                        numberOfLines={3}
                        textAlignVertical="top"
                      />
                    )}
                  />
                </View>
              </View>
            </ScrollView>
            </SheetScrollArea>

            <Pressable
              onPress={() => { void handleSubmit(onValid)(); }}
              disabled={isPending}
              className={`mt-md min-h-[48px] rounded-sm items-center justify-center ${
                isPending ? 'bg-primary/50' : 'bg-primary'
              }`}
            >
              <Text className="text-body text-white font-semibold" style={isColorful ? { color: colors.surface } : undefined}>
                {isPending ? tCommon('label.saving') : tCommon('button.save')}
              </Text>
            </Pressable>
            </>
            )}
          </SwipeToDismiss>
      </KeyboardAvoidingView>
    </Modal>
  );
}
