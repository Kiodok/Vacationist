import { useEffect, useState } from 'react';
import { View, Text, Pressable, Modal, TextInput, ScrollView, KeyboardAvoidingView, Keyboard, Switch } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useForm, Controller, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { updateAccommodationSchema, type UpdateAccommodationInput, type Accommodation, type Currency } from '@vacationist/types';
import { sanitizeDecimalInput, isDeadlinePassed } from '@vacationist/utils';
import { DateTimePickerField } from '../../../components/DateTimePickerField';
import { colors, useResolvedTheme } from '@vacationist/ui';
import { EntityCurrencyField } from '../../currencies/components/EntityCurrencyField';
import { useAccommodationCurrencyField } from '../../currencies/hooks/useAccommodationCurrencyField';
import { SwipeToDismiss } from '../../../components/SwipeToDismiss';
import { SheetScrollArea } from '../../../components/SheetScrollArea';
import { DiscardConfirmBar } from '../../../components/DiscardConfirmBar';
import { useDiscardGuard } from '../../../hooks/useDiscardGuard';
import { LinkPreviewCard } from '../../../components/LinkPreviewCard';
import { useLinkPreviewFetch } from '../../../hooks/useLinkPreviewFetch';
import { VotingDeadlineField } from '../../../components/VotingDeadlineField';

interface EditAccommodationSheetProps {
  visible: boolean;
  onClose: () => void;
  onSubmit: (input: UpdateAccommodationInput) => void;
  isPending: boolean;
  accommodation: Accommodation;
  currency: string;
  tripStartDate?: string | null;
  tripEndDate?: string | null;
  isOrganizer?: boolean;
}

export function EditAccommodationSheet({ visible, onClose, onSubmit, isPending, accommodation, currency, tripStartDate, tripEndDate, isOrganizer = false }: EditAccommodationSheetProps) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation('accommodations');
  const { t: tCommon } = useTranslation('common');
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';
  const [priceText, setPriceText] = useState('');
  const [initialPriceText, setInitialPriceText] = useState('');
  const { control, handleSubmit, reset, watch, setValue, formState: { errors, isDirty, dirtyFields } } = useForm<UpdateAccommodationInput>({
    resolver: zodResolver(updateAccommodationSchema),
  });
  const externalUrl = watch('external_url');
  const titleValue = watch('title');
  const { preview, isLoading: previewLoading, clearPreview } = useLinkPreviewFetch({
    url: externalUrl,
    initialPreview: accommodation.link_preview ?? null,
    enabled: visible,
  });

  useEffect(() => {
    if (visible && preview?.title && !titleValue?.trim() && !dirtyFields.title) {
      setValue('title', preview.title.slice(0, 100), { shouldDirty: true });
    }
  }, [visible, preview?.title, titleValue, dirtyFields.title, setValue]);

  const selectedCurrency = (watch('currency') || accommodation.currency || currency) as Currency;
  const currencyField = useAccommodationCurrencyField(selectedCurrency, (code) => setValue('currency', code));

  const checkIn = useWatch({ control, name: 'check_in_date' });
  const checkOut = useWatch({ control, name: 'check_out_date' });
  const dateOrderError = !!(checkIn && checkOut && checkOut <= checkIn);
  const votingClosesAt = useWatch({ control, name: 'voting_closes_at' });
  const deadlineError = !!(
    isOrganizer &&
    (votingClosesAt ?? null) !== (accommodation.voting_closes_at ?? null) &&
    votingClosesAt &&
    isDeadlinePassed(votingClosesAt)
  );

  const minDate = tripStartDate ? new Date(tripStartDate + 'T00:00:00') : undefined;
  const maxDate = tripEndDate ? new Date(tripEndDate + 'T00:00:00') : undefined;

  useEffect(() => {
    if (visible) {
      reset({
        title: accommodation.title,
        description: accommodation.description ?? undefined,
        price_total: accommodation.price_total ?? undefined,
        currency: accommodation.currency,
        is_business: accommodation.is_business,
        external_url: accommodation.external_url ?? undefined,
        maps_url: accommodation.maps_url ?? undefined,
        notes: accommodation.notes ?? undefined,
        check_in_date: accommodation.check_in_date ?? undefined,
        check_out_date: accommodation.check_out_date ?? undefined,
        voting_closes_at: accommodation.voting_closes_at ?? null,
      });
      const nextPriceText = accommodation.price_total != null ? String(accommodation.price_total) : '';
      setPriceText(nextPriceText);
      setInitialPriceText(nextPriceText);
    }
  }, [visible, accommodation]);

  const onValid = (data: UpdateAccommodationInput) => {
    if (dateOrderError) return;
    const deadlineChanged = (data.voting_closes_at ?? null) !== (accommodation.voting_closes_at ?? null);
    if (isOrganizer && deadlineChanged && data.voting_closes_at && isDeadlinePassed(data.voting_closes_at)) {
      return;
    }
    Keyboard.dismiss();
    const matchedPreview = preview && data.external_url && preview.url === data.external_url ? preview : null;
    const payload: UpdateAccommodationInput = { ...data, link_preview: matchedPreview };
    if (!isOrganizer) {
      delete payload.voting_closes_at;
    }
    onSubmit(payload);
  };

  const previewChanged = (preview?.url ?? null) !== (accommodation.link_preview?.url ?? null);
  const hasUnsavedInput = isDirty || priceText !== initialPriceText || previewChanged;
  const { requestClose, swipeProps, discardConfirmVisible, confirmDiscard, cancelDiscard } =
    useDiscardGuard({ visible, hasUnsavedInput, onClose });

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={requestClose}>
      <KeyboardAvoidingView behavior="padding" className="flex-1">
      <SwipeToDismiss
          {...swipeProps}
          className="bg-surface-elevated rounded-t-lg px-md pt-md max-h-[85%]"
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
            <Text className="text-heading-m text-text-primary">{t('edit.title')}</Text>
            <Pressable onPress={requestClose} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
              <Text className="text-text-secondary text-body">{tCommon("button.cancel")}</Text>
            </Pressable>
          </View>

          <SheetScrollArea>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <View className="gap-md">
              {/* Title */}
              <View className="gap-xs">
                <Text className="text-label text-text-muted uppercase">{t('field.title')} *</Text>
                <Controller
                  control={control}
                  name="title"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <TextInput
                      className="bg-surface border border-border rounded-sm px-md py-sm text-text-primary text-body"
                      placeholderTextColor={colors.textMuted}
                      placeholder={t('placeholder.title')}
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

              {/* Description */}
              <View className="gap-xs">
                <Text className="text-label text-text-muted uppercase">{t('field.description')}</Text>
                <Controller
                  control={control}
                  name="description"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <TextInput
                      className="bg-surface border border-border rounded-sm px-md py-sm text-text-primary text-body"
                      placeholderTextColor={colors.textMuted}
                      placeholder={t('placeholder.description')}
                      value={value ?? ''}
                      onChangeText={onChange}
                      onBlur={onBlur}
                      multiline
                      numberOfLines={3}
                      maxLength={1000}
                      style={{ minHeight: 80, textAlignVertical: 'top' }}
                    />
                  )}
                />
              </View>

              {/* Price */}
              <View className="gap-xs">
                <Text className="text-label text-text-muted uppercase">{t('field.price')} ({currencyField.currencySymbol})</Text>
                <View className="flex-row gap-xs">
                  <Controller
                    control={control}
                    name="price_total"
                    render={({ field: { onChange } }) => (
                      <TextInput
                        className="flex-1 bg-surface border border-border rounded-sm px-md py-sm text-text-primary text-body"
                        placeholderTextColor={colors.textMuted}
                        placeholder="0.00"
                        value={priceText}
                        onChangeText={(t) => {
                          const cleaned = sanitizeDecimalInput(t);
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

              {/* Business expense */}
              <Controller
                control={control}
                name="is_business"
                render={({ field: { onChange, value } }) => (
                  <View className="flex-row items-center justify-between py-xs">
                    <Text className="text-body text-text-primary">{t('field.businessExpense')}</Text>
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

              {/* External URL */}
              <View className="gap-xs">
                <Text className="text-label text-text-muted uppercase">{t('field.url')}</Text>
                <Controller
                  control={control}
                  name="external_url"
                  render={({ field: { onChange, value } }) => (
                    <TextInput
                      className="bg-surface border border-border rounded-sm px-md py-sm text-text-primary text-body"
                      placeholderTextColor={colors.textMuted}
                      placeholder={t('placeholder.url')}
                      value={value ?? ''}
                      onChangeText={(t) => onChange(t || null)}
                      autoCapitalize="none"
                      keyboardType="url"
                      maxLength={2048}
                    />
                  )}
                />
                {errors.external_url && (
                  <Text className="text-danger text-body-small">{errors.external_url.message}</Text>
                )}
                {previewLoading ? (
                  <Text className="text-label text-text-muted">{tCommon('linkPreview.loading')}</Text>
                ) : preview ? (
                  <LinkPreviewCard preview={preview} compact onRemove={clearPreview} />
                ) : null}
              </View>

              {/* Maps URL */}
              <View className="gap-xs">
                <Text className="text-label text-text-muted uppercase">{t('field.mapsUrl')}</Text>
                <Controller
                  control={control}
                  name="maps_url"
                  render={({ field: { onChange, value } }) => (
                    <TextInput
                      className="bg-surface border border-border rounded-sm px-md py-sm text-text-primary text-body"
                      placeholderTextColor={colors.textMuted}
                      placeholder={t('placeholder.mapsUrl')}
                      value={value ?? ''}
                      onChangeText={(t) => onChange(t || null)}
                      autoCapitalize="none"
                      keyboardType="url"
                      maxLength={2048}
                    />
                  )}
                />
                {errors.maps_url && (
                  <Text className="text-danger text-body-small">{errors.maps_url.message}</Text>
                )}
              </View>

              {/* Check-in date */}
              <Controller
                control={control}
                name="check_in_date"
                render={({ field: { onChange, value } }) => (
                  <DateTimePickerField
                    label={t('field.checkIn')}
                    value={value ?? null}
                    onChange={(v) => onChange(v ?? undefined)}
                    mode="date"
                    minimumDate={minDate}
                    maximumDate={maxDate}
                  />
                )}
              />

              {/* Check-out date */}
              <Controller
                control={control}
                name="check_out_date"
                render={({ field: { onChange, value } }) => (
                  <DateTimePickerField
                    label={t('field.checkOut')}
                    value={value ?? null}
                    onChange={(v) => onChange(v ?? undefined)}
                    mode="date"
                    minimumDate={minDate}
                    maximumDate={maxDate}
                  />
                )}
              />

              {dateOrderError && (
                <Text className="text-danger text-body-small">{t('error.checkOutBeforeCheckIn')}</Text>
              )}

              {/* Notes */}
              <View className="gap-xs">
                <Text className="text-label text-text-muted uppercase">{t('field.notes')}</Text>
                <Controller
                  control={control}
                  name="notes"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <TextInput
                      className="bg-surface border border-border rounded-sm px-md py-sm text-text-primary text-body"
                      placeholderTextColor={colors.textMuted}
                      placeholder={t('placeholder.notes')}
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

              {/* Voting Deadline — organizer only while voting is open */}
              {isOrganizer && accommodation.voting_open && (
                <Controller
                  control={control}
                  name="voting_closes_at"
                  render={({ field: { onChange, value } }) => (
                    <VotingDeadlineField
                      value={value ?? null}
                      onChange={onChange}
                      error={errors.voting_closes_at?.message}
                    />
                  )}
                />
              )}

              {/* Submit */}
              <Pressable
                onPress={() => { void handleSubmit(onValid)(); }}
                disabled={isPending || dateOrderError || deadlineError}
                className={`items-center py-sm rounded-md mt-sm ${
                  isPending || dateOrderError || deadlineError ? 'bg-primary/50' : 'bg-primary'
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
