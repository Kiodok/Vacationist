import { View, Text, Pressable, Modal, TextInput, ScrollView, KeyboardAvoidingView, Keyboard } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { bookTransferFlightSchema, type BookTransferFlightInput } from '@vacationist/types';
import { colors, useResolvedTheme } from '@vacationist/ui';
import { SwipeToDismiss } from '../../../components/SwipeToDismiss';
import { SheetScrollArea } from '../../../components/SheetScrollArea';
import { DiscardConfirmBar } from '../../../components/DiscardConfirmBar';
import { useDiscardGuard } from '../../../hooks/useDiscardGuard';

interface BookFlightSheetProps {
  visible: boolean;
  onClose: () => void;
  onSubmit: (input: BookTransferFlightInput) => void;
  isPending: boolean;
  /** A round-trip ("outbound-return") flight is booked with two flight numbers (outbound +
   * return) and one shared booking reference; any other direction has a single flight number. */
  direction: string;
}

export function BookFlightSheet({ visible, onClose, onSubmit, isPending, direction }: BookFlightSheetProps) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation('transfer');
  const { t: tCommon } = useTranslation("common");
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';
  const isRoundTrip = direction === 'outbound-return';
  const { control, handleSubmit, reset, formState: { errors, isDirty } } = useForm<BookTransferFlightInput>({
    resolver: zodResolver(bookTransferFlightSchema),
    defaultValues: { flight_number: '', return_flight_number: '', booking_reference: '' },
  });

  const onValid = (data: BookTransferFlightInput) => {
    Keyboard.dismiss();
    onSubmit({
      flight_number: data.flight_number || undefined,
      return_flight_number: isRoundTrip ? data.return_flight_number || undefined : undefined,
      booking_reference: data.booking_reference || undefined,
    });
    reset();
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const hasUnsavedInput = isDirty;
  const { requestClose, swipeProps, discardConfirmVisible, confirmDiscard, cancelDiscard } =
    useDiscardGuard({ visible, hasUnsavedInput, onClose: handleClose });

  const inputClass = 'bg-surface border border-border rounded-sm px-md py-sm text-text-primary text-body';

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
              <Text className="text-heading-m text-text-primary">{t('action.book')}</Text>
              <Pressable onPress={requestClose} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
                <Text className="text-text-secondary text-body">{tCommon('button.cancel')}</Text>
              </Pressable>
            </View>

            <SheetScrollArea>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View className="gap-md">
                <View className="gap-xs">
                  <Text className="text-label text-text-muted uppercase">
                    {isRoundTrip ? t('flight.field.flightNumberOutbound') : t('flight.field.flightNumber')}
                  </Text>
                  <Controller
                    control={control}
                    name="flight_number"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        className={inputClass}
                        placeholderTextColor="#5C5C5C"
                        placeholder={t('flight.placeholder.flightNumber')}
                        value={value ?? ''}
                        onChangeText={onChange}
                        onBlur={onBlur}
                        autoCapitalize="characters"
                        maxLength={20}
                      />
                    )}
                  />
                  {errors.flight_number && (
                    <Text className="text-danger text-body-small">{errors.flight_number.message}</Text>
                  )}
                </View>

                {isRoundTrip && (
                  <View className="gap-xs">
                    <Text className="text-label text-text-muted uppercase">{t('flight.field.flightNumberReturn')}</Text>
                    <Controller
                      control={control}
                      name="return_flight_number"
                      render={({ field: { onChange, onBlur, value } }) => (
                        <TextInput
                          className={inputClass}
                          placeholderTextColor="#5C5C5C"
                          placeholder={t('flight.placeholder.flightNumberReturn')}
                          value={value ?? ''}
                          onChangeText={onChange}
                          onBlur={onBlur}
                          autoCapitalize="characters"
                          maxLength={20}
                        />
                      )}
                    />
                    {errors.return_flight_number && (
                      <Text className="text-danger text-body-small">{errors.return_flight_number.message}</Text>
                    )}
                  </View>
                )}

                <View className="gap-xs">
                  <Text className="text-label text-text-muted uppercase">{t('flight.field.bookingRef')}</Text>
                  <Controller
                    control={control}
                    name="booking_reference"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        className={inputClass}
                        placeholderTextColor="#5C5C5C"
                        placeholder={t('flight.placeholder.bookingRef')}
                        value={value ?? ''}
                        onChangeText={onChange}
                        onBlur={onBlur}
                        autoCapitalize="characters"
                        maxLength={50}
                      />
                    )}
                  />
                  {errors.booking_reference && (
                    <Text className="text-danger text-body-small">{errors.booking_reference.message}</Text>
                  )}
                </View>

                <Pressable
                  onPress={() => { void handleSubmit(onValid)(); }}
                  disabled={isPending}
                  className={`items-center py-sm rounded-md mt-sm ${isPending ? 'bg-primary/50' : 'bg-primary'}`}
                  style={({ pressed }) => ({ minHeight: 48, opacity: pressed ? 0.7 : 1 })}
                >
                  <Text className="text-white text-body font-semibold" style={isColorful ? { color: colors.surface } : undefined}>
                    {isPending ? tCommon('label.saving') : t('action.book')}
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
