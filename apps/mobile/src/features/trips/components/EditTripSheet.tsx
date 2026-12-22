import { useEffect, useState } from 'react';
import { View, Text, Pressable, Modal, TextInput, KeyboardAvoidingView } from 'react-native';
import { ScrollView } from '@vacationist/ui';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SwipeToDismiss } from '../../../components/SwipeToDismiss';
import { SheetScrollArea } from '../../../components/SheetScrollArea';
import { DiscardConfirmBar } from '../../../components/DiscardConfirmBar';
import { useDiscardGuard } from '../../../hooks/useDiscardGuard';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { updateTripSchema, type UpdateTripInput, TRIP_DESCRIPTION_MAX_LENGTH } from '@vacationist/types';
import type { Trip } from '@vacationist/types';
import { DateTimePickerField } from '../../../components/DateTimePickerField';
import { DestinationField } from './DestinationField';
import { ThemedIcon, colors, useResolvedTheme } from '@vacationist/ui';
import { useCurrencies } from '../../currencies/hooks/useCurrencies';
import { useExpenses } from '../../expenses/hooks/useExpenses';

interface EditTripSheetProps {
  visible: boolean;
  onClose: () => void;
  onSubmit: (input: UpdateTripInput) => void;
  isPending: boolean;
  trip: Trip & { member_count: number };
}

export function EditTripSheet({ visible, onClose, onSubmit, isPending, trip }: EditTripSheetProps) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation('trips');
  const { t: tCommon } = useTranslation("common");
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';
  const [showCurrencyPicker, setShowCurrencyPicker] = useState(false);
  const [currencyQuery, setCurrencyQuery] = useState('');
  const { data: currencies = [] } = useCurrencies();
  // base_currency is locked once the trip has any expenses (enforced DB-side by
  // restrict_trip_base_currency_update — see 20260809100005_lock_base_currency_after_expense.sql).
  // This is the UX-side heads-up so the picker never shows a value the server will reject.
  const { data: expensesData } = useExpenses(trip.id);
  const hasExpenses = (expensesData?.pages[0]?.items.length ?? 0) > 0;
  const { control, handleSubmit, reset, watch, setValue, formState: { errors, isDirty } } = useForm<UpdateTripInput>({
    resolver: zodResolver(updateTripSchema),
  });
  const destinationName = watch('destination_name') ?? null;
  const destinationSlug = watch('destination_slug') ?? null;
  const destinationCountryCode = watch('destination_country_code') ?? null;

  const handleClose = () => {
    reset();
    onClose();
  };

  const hasUnsavedInput = isDirty;
  const { requestClose, swipeProps, discardConfirmVisible, confirmDiscard, cancelDiscard } =
    useDiscardGuard({ visible, hasUnsavedInput, onClose: handleClose });

  const filteredCurrencies = currencyQuery.trim()
    ? currencies.filter(
        (c) =>
          c.code.toLowerCase().includes(currencyQuery.trim().toLowerCase()) ||
          c.name.toLowerCase().includes(currencyQuery.trim().toLowerCase()),
      )
    : currencies;

  useEffect(() => {
    if (!visible) { setShowCurrencyPicker(false); setCurrencyQuery(''); }
  }, [visible]);

  useEffect(() => {
    if (visible) {
      reset({
        title: trip.title,
        description: trip.description ?? undefined,
        destination_name: trip.destination_name ?? null,
        destination_slug: trip.destination_slug ?? null,
        destination_country_code: trip.destination_country_code ?? null,
        start_date: trip.start_date ?? null,
        end_date: trip.end_date ?? null,
        budget_per_person: trip.budget_per_person ?? null,
        base_currency: trip.base_currency,
      });
    }
  }, [visible, trip]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={requestClose}>
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <SwipeToDismiss
          {...swipeProps}
          className="bg-surface-elevated rounded-t-lg px-md pt-md max-h-[92%]"
          style={{ paddingBottom: Math.max(insets.bottom, 32) + 16 }}
        >
            {/* Handle bar */}
            <View className="items-center mb-md">
              <View className="w-[36px] h-[4px] rounded-full bg-border" />
            </View>

            {discardConfirmVisible ? (
              <DiscardConfirmBar onCancel={cancelDiscard} onDiscard={confirmDiscard} />
            ) : (
            <>
            <View className="flex-row items-center justify-between mb-md">
              <Text className="text-heading-m text-text-primary">{t('overview.editTrip')}</Text>
              <Pressable onPress={requestClose} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
                <Text className="text-text-secondary text-body">{tCommon('button.cancel')}</Text>
              </Pressable>
            </View>

            <SheetScrollArea>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View className="gap-md">
                {/* Title */}
                <View className="gap-xs">
                  <Text className="text-label text-text-muted uppercase">
                    {t('field.tripName')}<Text className="text-danger"> *</Text>
                  </Text>
                  <Controller
                    control={control}
                    name="title"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        className="bg-surface border border-border rounded-sm px-md py-sm text-text-primary text-body"
                        placeholderTextColor="#5C5C5C"
                        placeholder="e.g. Summer in Portugal"
                        value={value ?? ''}
                        onChangeText={onChange}
                        onBlur={onBlur}
                        maxLength={100}
                        autoCapitalize="sentences"
                      />
                    )}
                  />
                  {errors.title && (
                    <Text className="text-danger text-body-small">{errors.title.message}</Text>
                  )}
                </View>

                {/* Description */}
                <View className="gap-xs">
                  <Text className="text-label text-text-muted uppercase">{t('field.description')}</Text>
                  <Controller
                    control={control}
                    name="description"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        className="bg-surface border border-border rounded-sm px-md py-sm text-text-primary text-body"
                        placeholderTextColor="#5C5C5C"
                        placeholder="What's this trip about?"
                        value={value ?? ''}
                        onChangeText={(t) => onChange(t || null)}
                        onBlur={onBlur}
                        multiline
                        numberOfLines={3}
                        maxLength={TRIP_DESCRIPTION_MAX_LENGTH}
                        style={{ minHeight: 80, textAlignVertical: 'top' }}
                      />
                    )}
                  />
                </View>

                {/* Dates */}
                <View className="gap-xs">
                  <View className="flex-row gap-md">
                    <View className="flex-1">
                      <Controller
                        control={control}
                        name="start_date"
                        render={({ field: { onChange, value } }) => (
                          <DateTimePickerField
                            label={t('field.startDate')}
                            mode="date"
                            value={value ?? null}
                            onChange={(v) => onChange(v || null)}
                            error={errors.start_date?.message}
                            clearable
                          />
                        )}
                      />
                    </View>
                    <View className="flex-1">
                      <Controller
                        control={control}
                        name="end_date"
                        render={({ field: { onChange, value } }) => (
                          <DateTimePickerField
                            label={t('field.endDate')}
                            mode="date"
                            value={value ?? null}
                            onChange={(v) => onChange(v || null)}
                            error={errors.end_date?.message}
                            clearable
                          />
                        )}
                      />
                    </View>
                  </View>
                  <Text className="text-body-small text-text-muted">
                    {t('create.datesOptionalHint')}
                  </Text>
                </View>

                {/* Destination */}
                <DestinationField
                  value={{
                    name: destinationName,
                    slug: destinationSlug,
                    countryCode: destinationCountryCode,
                  }}
                  onChange={(next) => {
                    setValue('destination_name', next.destination_name, { shouldDirty: true });
                    setValue('destination_slug', next.destination_slug, { shouldDirty: true });
                    setValue('destination_country_code', next.destination_country_code, { shouldDirty: true });
                  }}
                  labelClassName="text-label text-text-muted uppercase"
                />

                {/* Budget + Currency */}
                <View className="flex-row gap-md">
                  <View className="flex-1">
                    <View className="gap-xs">
                      <Text className="text-label text-text-muted uppercase">{t('field.budget')}</Text>
                      <Controller
                        control={control}
                        name="budget_per_person"
                        render={({ field: { onChange, onBlur, value } }) => (
                          <TextInput
                            className="min-h-[48px] bg-surface border border-border rounded-sm px-md text-text-primary text-body"
                            placeholderTextColor="#5C5C5C"
                            placeholder="0.00"
                            value={value != null ? String(value) : ''}
                            onChangeText={(t) => {
                              const num = parseFloat(t.replace(',', '.'));
                              onChange(isNaN(num) ? null : num);
                            }}
                            onBlur={onBlur}
                            keyboardType="decimal-pad"
                          />
                        )}
                      />
                      {errors.budget_per_person && (
                        <Text className="text-danger text-body-small">{errors.budget_per_person.message}</Text>
                      )}
                    </View>
                  </View>
                  <View className="flex-1">
                    <Controller
                      control={control}
                      name="base_currency"
                      render={({ field: { value, onChange } }) => (
                        <View className="gap-xs">
                          <Text className="text-label text-text-muted uppercase">
                            {t('field.currency')}<Text className="text-danger"> *</Text>
                          </Text>
                          {hasExpenses ? (
                            <View className="bg-surface border border-border rounded-sm px-md flex-row items-center justify-between min-h-[48px] opacity-60">
                              <Text className="text-body font-semibold text-text-primary">{value}</Text>
                              <ThemedIcon name="lock-closed-outline" size={14} color={colors.textMuted} />
                            </View>
                          ) : (
                            <>
                              <Pressable
                                onPress={() => setShowCurrencyPicker((v) => !v)}
                                className="bg-surface border border-border rounded-sm px-md flex-row items-center justify-between min-h-[48px]"
                                style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
                              >
                                <Text className="text-body font-semibold text-text-primary">{value}</Text>
                                <ThemedIcon name={showCurrencyPicker ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textSecondary} />
                              </Pressable>
                              {showCurrencyPicker && (
                                <View className="bg-surface border border-border rounded-sm mt-xs overflow-hidden">
                                  <View className="px-sm py-xs border-b border-border">
                                    <TextInput
                                      className="text-body-small text-text-primary px-sm py-xs"
                                      placeholder={t('field.currencySearch')}
                                      placeholderTextColor={colors.textMuted}
                                      value={currencyQuery}
                                      onChangeText={setCurrencyQuery}
                                      autoCapitalize="characters"
                                      autoCorrect={false}
                                    />
                                  </View>
                                  <ScrollView style={{ maxHeight: 240 }} nestedScrollEnabled showsVerticalScrollIndicator={false}>
                                    {filteredCurrencies.map((c) => (
                                      <Pressable
                                        key={c.code}
                                        onPress={() => { onChange(c.code); setShowCurrencyPicker(false); setCurrencyQuery(''); }}
                                        className="px-md py-sm flex-row items-center justify-between"
                                        style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1, backgroundColor: value === c.code ? `${colors.primary}1F` : 'transparent' })}
                                      >
                                        <View className="flex-1 flex-row items-center gap-xs">
                                          <Text className={`text-body ${value === c.code ? 'text-primary font-semibold' : 'text-text-primary'}`}>{c.code}</Text>
                                          <Text className="text-body-small text-text-secondary flex-1" numberOfLines={1}>{c.name}</Text>
                                        </View>
                                        {value === c.code && <ThemedIcon name="checkmark" size={16} color={colors.primary} />}
                                      </Pressable>
                                    ))}
                                  </ScrollView>
                                </View>
                              )}
                            </>
                          )}
                        </View>
                      )}
                    />
                  </View>
                </View>

                {/* Submit */}
                <Pressable
                  onPress={() => { void handleSubmit(onSubmit)(); }}
                  disabled={isPending}
                  className={`items-center py-sm rounded-md mt-sm ${
                    isPending ? 'bg-primary/50' : 'bg-primary'
                  }`}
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
