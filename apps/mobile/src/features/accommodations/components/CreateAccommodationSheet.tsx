import { useState, useEffect } from 'react';
import { View, Text, Pressable, Modal, TextInput, ScrollView, KeyboardAvoidingView, Keyboard, Switch } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useForm, Controller, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { createAccommodationSchema, type CreateAccommodationInput, type Currency } from '@vacationist/types';
import { sanitizeDecimalInput, isDeadlinePassed } from '@vacationist/utils';
import { DateTimePickerField } from '../../../components/DateTimePickerField';
import { colors, useResolvedTheme } from '@vacationist/ui';
import { EntityCurrencyField } from '../../currencies/components/EntityCurrencyField';
import { initialAccommodationCurrency, useAccommodationCurrencyField } from '../../currencies/hooks/useAccommodationCurrencyField';
import { SwipeToDismiss } from '../../../components/SwipeToDismiss';
import { SheetScrollArea } from '../../../components/SheetScrollArea';
import { DiscardConfirmBar } from '../../../components/DiscardConfirmBar';
import { useDiscardGuard } from '../../../hooks/useDiscardGuard';
import { LinkPreviewCard } from '../../../components/LinkPreviewCard';
import { useLinkPreviewFetch } from '../../../hooks/useLinkPreviewFetch';
import { VotingDeadlineField } from '../../../components/VotingDeadlineField';

interface CreateAccommodationSheetProps {
  visible: boolean;
  onClose: () => void;
  onSubmit: (input: CreateAccommodationInput) => void;
  isPending: boolean;
  currency: string;
  tripStartDate?: string | null;
  tripEndDate?: string | null;
}

export function CreateAccommodationSheet({ visible, onClose, onSubmit, isPending, currency, tripStartDate, tripEndDate }: CreateAccommodationSheetProps) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation('accommodations');
  const { t: tCommon } = useTranslation("common");
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';
  const [priceText, setPriceText] = useState('');
  const { control, handleSubmit, reset, watch, setValue, formState: { errors, isDirty, dirtyFields } } = useForm<CreateAccommodationInput>({
    resolver: zodResolver(createAccommodationSchema),
    defaultValues: {
      title: '',
      currency: initialAccommodationCurrency(currency),
      auto_close: false,
      blind_voting: false,
      voting_closes_at: null,
      is_business: false,
      check_in_date: tripStartDate ?? undefined,
      check_out_date: tripEndDate ?? undefined,
    },
  });
  const externalUrl = watch('external_url');
  const titleValue = watch('title');
  const { preview, isLoading: previewLoading, clearPreview } = useLinkPreviewFetch({
    url: externalUrl,
    enabled: visible,
  });

  useEffect(() => {
    if (visible && preview?.title && !titleValue?.trim() && !dirtyFields.title) {
      setValue('title', preview.title.slice(0, 100), { shouldDirty: true });
    }
  }, [visible, preview?.title, titleValue, dirtyFields.title, setValue]);

  const selectedCurrency = (watch('currency') || currency) as Currency;
  const currencyField = useAccommodationCurrencyField(selectedCurrency, (code) => setValue('currency', code));

  const checkIn = useWatch({ control, name: 'check_in_date' });
  const checkOut = useWatch({ control, name: 'check_out_date' });
  const dateOrderError = !!(checkIn && checkOut && checkOut <= checkIn);
  const votingClosesAt = useWatch({ control, name: 'voting_closes_at' });
  const deadlineError = !!(votingClosesAt && isDeadlinePassed(votingClosesAt));

  const minDate = tripStartDate ? new Date(tripStartDate + 'T00:00:00') : undefined;
  const maxDate = tripEndDate ? new Date(tripEndDate + 'T00:00:00') : undefined;

  // Re-computed on every call (not a stale mount-time snapshot) so a currency picked for one
  // entry is reflected as the default for the very next one in the same sheet-open session.
  const resetValues = () => ({
    title: '',
    currency: initialAccommodationCurrency(currency),
    auto_close: false,
    blind_voting: false,
    voting_closes_at: null,
    is_business: false,
    check_in_date: tripStartDate ?? undefined,
    check_out_date: tripEndDate ?? undefined,
  });

  // Re-sync trip date defaults when the sheet opens (trip data may load after initial render).
  useEffect(() => {
    if (visible) {
      reset(resetValues());
      setPriceText('');
    }
  }, [visible, tripStartDate, tripEndDate]);

  const onValid = (data: CreateAccommodationInput) => {
    if (dateOrderError) return;
    if (data.voting_closes_at && isDeadlinePassed(data.voting_closes_at)) return;
    Keyboard.dismiss();
    const matchedPreview = preview && data.external_url && preview.url === data.external_url ? preview : null;
    onSubmit({ ...data, link_preview: matchedPreview });
    clearPreview();
    reset(resetValues());
    setPriceText('');
  };

  const handleClose = () => {
    clearPreview();
    reset(resetValues());
    setPriceText('');
    onClose();
  };

  const hasUnsavedInput = isDirty || priceText !== '';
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
          {/* Handle bar */}
          <View className="items-center mb-md">
            <View className="w-[36px] h-[4px] rounded-full bg-border" />
          </View>

          {discardConfirmVisible ? (
            <DiscardConfirmBar onCancel={cancelDiscard} onDiscard={confirmDiscard} />
          ) : (
          <>
          <View className="flex-row items-center justify-between mb-md">
            <Text className="text-heading-m text-text-primary">{tCommon('button.add')}</Text>
            <Pressable onPress={requestClose} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
              <Text className="text-text-secondary text-body">{tCommon('button.cancel')}</Text>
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

              {/* Auto Close */}
              <Controller
                control={control}
                name="auto_close"
                render={({ field: { onChange, value } }) => (
                  <View className="flex-row items-center justify-between py-xs">
                    <Text className="text-body text-text-primary">{t('field.autoClose')}</Text>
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

              {/* Blind Voting */}
              <Controller
                control={control}
                name="blind_voting"
                render={({ field: { onChange, value } }) => (
                  <View className="flex-row items-center justify-between py-xs">
                    <View className="flex-1 pr-sm">
                      <Text className="text-body text-text-primary">{t('field.blindVoting')}</Text>
                      <Text className="text-body-small text-text-muted">{t('field.blindVotingHint')}</Text>
                    </View>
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

              {/* Voting Deadline */}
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
