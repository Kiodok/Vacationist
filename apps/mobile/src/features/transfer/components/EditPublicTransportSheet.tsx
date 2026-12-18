import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View, Text, Pressable, Modal, TextInput, ScrollView, KeyboardAvoidingView, Keyboard, Switch } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { updateTransferPublicTransportSchema, type UpdateTransferPublicTransportInput, type TransferPublicTransport, type Currency } from '@vacationist/types';
import { sanitizeDecimalInput } from '@vacationist/utils';
import { DateTimePickerField } from '../../../components/DateTimePickerField';
import { colors, useResolvedTheme } from '@vacationist/ui';
import { EntityCurrencyField } from '../../currencies/components/EntityCurrencyField';
import { useTransferCurrencyField } from '../../currencies/hooks/useTransferCurrencyField';
import { SwipeToDismiss } from '../../../components/SwipeToDismiss';
import { SheetScrollArea } from '../../../components/SheetScrollArea';
import { DiscardConfirmBar } from '../../../components/DiscardConfirmBar';
import { useDiscardGuard } from '../../../hooks/useDiscardGuard';

interface EditPublicTransportSheetProps {
  visible: boolean;
  onClose: () => void;
  onSubmit: (input: UpdateTransferPublicTransportInput) => void;
  isPending: boolean;
  entry: TransferPublicTransport;
  currency: string;
  tripStartDate?: string;
  tripEndDate?: string;
}

function parseMinDate(isoLocal: string | null | undefined): Date | undefined {
  if (!isoLocal) return undefined;
  const [datePart, timePart] = isoLocal.split('T');
  if (!datePart) return undefined;
  const [y, m, d] = datePart.split('-').map(Number);
  const [h = 0, min = 0] = (timePart ?? '').split(':').map(Number);
  return new Date(y, m - 1, d, h, min);
}

export function EditPublicTransportSheet({ visible, onClose, onSubmit, isPending, entry, currency, tripStartDate, tripEndDate }: EditPublicTransportSheetProps) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation('transfer');
  const { t: tCommon } = useTranslation('common');
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';
  const [priceText, setPriceText] = useState('');
  const [initialPriceText, setInitialPriceText] = useState('');

  const { control, handleSubmit, reset, watch, setValue, formState: { errors, isDirty } } = useForm<UpdateTransferPublicTransportInput>({
    resolver: zodResolver(updateTransferPublicTransportSchema),
  });

  const departureTime = watch('departure_time');
  const selectedCurrency = (watch('currency') || entry.currency || currency) as Currency;
  const currencyField = useTransferCurrencyField(selectedCurrency, (code) => setValue('currency', code));

  useEffect(() => {
    if (visible) {
      reset({
        title: entry.title,
        company: entry.company ?? undefined,
        departure_location: entry.departure_location ?? undefined,
        arrival_location: entry.arrival_location ?? undefined,
        departure_time: entry.departure_time ?? undefined,
        arrival_time: entry.arrival_time ?? undefined,
        booking_reference: entry.booking_reference ?? undefined,
        price_total: entry.price_total ?? undefined,
        currency: entry.currency,
        is_business: entry.is_business,
        external_url: entry.external_url ?? undefined,
        notes: entry.notes ?? undefined,
      });
      const nextPriceText = entry.price_total != null ? String(entry.price_total) : '';
      setPriceText(nextPriceText);
      setInitialPriceText(nextPriceText);
    }
  }, [visible, entry]);

  const onValid = (data: UpdateTransferPublicTransportInput) => {
    Keyboard.dismiss();
    onSubmit(data);
  };

  const hasUnsavedInput = isDirty || priceText !== initialPriceText;
  const { requestClose, swipeProps, discardConfirmVisible, confirmDiscard, cancelDiscard } =
    useDiscardGuard({ visible, hasUnsavedInput, onClose });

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
            <View className="flex-row items-center justify-between mb-md">
              <Text className="text-heading-m text-text-primary">{t('publicTransport.edit.title')}</Text>
              <Pressable onPress={requestClose} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
                <Text className="text-text-secondary text-body">{tCommon('button.cancel')}</Text>
              </Pressable>
            </View>

            <SheetScrollArea>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View className="gap-md">
                {/* Title */}
                <View className="gap-xs">
                  <Text className="text-label text-text-muted uppercase">{t('publicTransport.field.title')} *</Text>
                  <Controller
                    control={control}
                    name="title"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        className="bg-surface border border-border rounded-sm px-md py-sm text-text-primary text-body"
                        placeholderTextColor="#5C5C5C"
                        placeholder={t('publicTransport.placeholder.title')}
                        value={value ?? ''}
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

                {/* Company / operator */}
                <View className="gap-xs">
                  <Text className="text-label text-text-muted uppercase">{t('publicTransport.field.company')}</Text>
                  <Controller
                    control={control}
                    name="company"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        className="bg-surface border border-border rounded-sm px-md py-sm text-text-primary text-body"
                        placeholderTextColor="#5C5C5C"
                        placeholder={t('publicTransport.placeholder.company')}
                        value={value ?? ''}
                        onChangeText={onChange}
                        onBlur={onBlur}
                        maxLength={100}
                      />
                    )}
                  />
                </View>

                {/* Locations */}
                <View className="gap-xs">
                  <Text className="text-label text-text-muted uppercase">{t('publicTransport.field.departureLocation')}</Text>
                  <Controller
                    control={control}
                    name="departure_location"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        className="bg-surface border border-border rounded-sm px-md py-sm text-text-primary text-body"
                        placeholderTextColor="#5C5C5C"
                        placeholder={t('publicTransport.placeholder.departureLocation')}
                        value={value ?? ''}
                        onChangeText={onChange}
                        onBlur={onBlur}
                        maxLength={200}
                      />
                    )}
                  />
                </View>

                <View className="gap-xs">
                  <Text className="text-label text-text-muted uppercase">{t('publicTransport.field.arrivalLocation')}</Text>
                  <Controller
                    control={control}
                    name="arrival_location"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        className="bg-surface border border-border rounded-sm px-md py-sm text-text-primary text-body"
                        placeholderTextColor="#5C5C5C"
                        placeholder={t('publicTransport.placeholder.arrivalLocation')}
                        value={value ?? ''}
                        onChangeText={onChange}
                        onBlur={onBlur}
                        maxLength={200}
                      />
                    )}
                  />
                </View>

                {/* Departure date + time */}
                <View className="gap-xs">
                  <Text className="text-label text-text-muted uppercase">{t('publicTransport.field.departureTime')}</Text>
                  <View className="flex-row gap-sm">
                    <View className="flex-1">
                      <Controller
                        control={control}
                        name="departure_time"
                        render={({ field: { onChange, value } }) => (
                          <DateTimePickerField
                            mode="date"
                            value={value ? value.split('T')[0] : null}
                            onChange={(date) => {
                              const time = value?.split('T')[1] ?? null;
                              onChange(date && time ? `${date}T${time}` : date ? `${date}T00:00` : null);
                            }}
                            placeholder={tCommon('placeholder.date')}
                            minimumDate={tripStartDate ? new Date(tripStartDate + 'T00:00:00') : undefined}
                            maximumDate={tripEndDate ? new Date(tripEndDate + 'T23:59:59') : undefined}
                          />
                        )}
                      />
                    </View>
                    <View className="flex-1">
                      <Controller
                        control={control}
                        name="departure_time"
                        render={({ field: { onChange, value } }) => (
                          <DateTimePickerField
                            mode="time"
                            value={value ? value.split('T')[1] : null}
                            onChange={(time) => {
                              const date = value?.split('T')[0] ?? null;
                              onChange(date && time ? `${date}T${time}` : null);
                            }}
                            placeholder={tCommon('placeholder.time')}
                          />
                        )}
                      />
                    </View>
                  </View>
                </View>

                {/* Arrival date + time */}
                <View className="gap-xs">
                  <Text className="text-label text-text-muted uppercase">{t('publicTransport.field.arrivalTime')}</Text>
                  <View className="flex-row gap-sm">
                    <View className="flex-1">
                      <Controller
                        control={control}
                        name="arrival_time"
                        render={({ field: { onChange, value } }) => (
                          <DateTimePickerField
                            mode="date"
                            value={value ? value.split('T')[0] : null}
                            onChange={(date) => {
                              const time = value?.split('T')[1] ?? null;
                              onChange(date && time ? `${date}T${time}` : date ? `${date}T00:00` : null);
                            }}
                            placeholder={tCommon('placeholder.date')}
                            minimumDate={parseMinDate(departureTime)}
                            maximumDate={tripEndDate ? new Date(tripEndDate + 'T23:59:59') : undefined}
                          />
                        )}
                      />
                    </View>
                    <View className="flex-1">
                      <Controller
                        control={control}
                        name="arrival_time"
                        render={({ field: { onChange, value } }) => (
                          <DateTimePickerField
                            mode="time"
                            value={value ? value.split('T')[1] : null}
                            onChange={(time) => {
                              const date = value?.split('T')[0] ?? null;
                              onChange(date && time ? `${date}T${time}` : null);
                            }}
                            placeholder={tCommon('placeholder.time')}
                          />
                        )}
                      />
                    </View>
                  </View>
                </View>

                {/* Booking Reference */}
                <View className="gap-xs">
                  <Text className="text-label text-text-muted uppercase">{t('publicTransport.field.bookingRef')}</Text>
                  <Controller
                    control={control}
                    name="booking_reference"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        className="bg-surface border border-border rounded-sm px-md py-sm text-text-primary text-body"
                        placeholderTextColor="#5C5C5C"
                        placeholder={t('publicTransport.placeholder.bookingRef')}
                        value={value ?? ''}
                        onChangeText={onChange}
                        onBlur={onBlur}
                        autoCapitalize="characters"
                        maxLength={50}
                      />
                    )}
                  />
                </View>

                {/* Price */}
                <View className="gap-xs">
                  <Text className="text-label text-text-muted uppercase">{t('publicTransport.field.price')} ({currencyField.currencySymbol})</Text>
                  <View className="flex-row gap-xs">
                    <Controller
                      control={control}
                      name="price_total"
                      render={({ field: { onChange } }) => (
                        <TextInput
                          className="flex-1 bg-surface border border-border rounded-sm px-md py-sm text-text-primary text-body"
                          placeholderTextColor="#5C5C5C"
                          placeholder={t('publicTransport.placeholder.price')}
                          value={priceText}
                          onChangeText={(text) => {
                            const cleaned = sanitizeDecimalInput(text);
                            setPriceText(cleaned);
                            const num = parseFloat(cleaned);
                            onChange(isNaN(num) ? null : num);
                          }}
                          keyboardType="decimal-pad"
                        />
                      )}
                    />
                    <EntityCurrencyField
                      selectedCurrency={selectedCurrency}
                      pickerVisible={currencyField.pickerVisible}
                      onOpen={currencyField.openPicker}
                      onClose={currencyField.closePicker}
                      onSelect={currencyField.onSelect}
                    />
                  </View>
                </View>

                {/* External URL */}
                <View className="gap-xs">
                  <Text className="text-label text-text-muted uppercase">{t('publicTransport.field.url')}</Text>
                  <Controller
                    control={control}
                    name="external_url"
                    render={({ field: { onChange, value } }) => (
                      <TextInput
                        className="bg-surface border border-border rounded-sm px-md py-sm text-text-primary text-body"
                        placeholderTextColor="#5C5C5C"
                        placeholder={t('publicTransport.placeholder.url')}
                        value={value ?? ''}
                        onChangeText={(text) => onChange(text || null)}
                        autoCapitalize="none"
                        keyboardType="url"
                        maxLength={2048}
                      />
                    )}
                  />
                  {errors.external_url && (
                    <Text className="text-danger text-body-small">{errors.external_url.message}</Text>
                  )}
                </View>

                {/* Notes */}
                <View className="gap-xs">
                  <Text className="text-label text-text-muted uppercase">{t('publicTransport.field.notes')}</Text>
                  <Controller
                    control={control}
                    name="notes"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        className="bg-surface border border-border rounded-sm px-md py-sm text-text-primary text-body"
                        placeholderTextColor="#5C5C5C"
                        placeholder={t('publicTransport.placeholder.notes')}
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

                {/* Business expense */}
                <Controller
                  control={control}
                  name="is_business"
                  render={({ field: { onChange, value } }) => (
                    <View className="flex-row items-center justify-between py-xs">
                      <Text className="text-body text-text-primary">{t('publicTransport.field.businessExpense')}</Text>
                      <Switch
                        value={value ?? false}
                        onValueChange={onChange}
                        trackColor={{ false: '#3E3E3E', true: isColorful ? colors.surface : colors.primary }}
                        thumbColor={isColorful ? colors.surfaceElevated : '#FFFFFF'}
                        ios_backgroundColor="#3E3E3E"
                      />
                    </View>
                  )}
                />

                <Pressable
                  onPress={() => { void handleSubmit(onValid)(); }}
                  disabled={isPending}
                  className={`items-center py-sm rounded-md mt-sm ${isPending ? 'bg-primary/50' : 'bg-primary'}`}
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
