import { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, Modal, TextInput, KeyboardAvoidingView, Switch } from 'react-native';
import { ScrollView } from '@vacationist/ui';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { createActivitySchemaForTrip, type CreateActivityInput, type Currency, ACTIVITY_CATEGORIES } from '@vacationist/types';
import { sanitizeDecimalInput, isDeadlinePassed } from '@vacationist/utils';
import { DateTimePickerField } from '../../../components/DateTimePickerField';
import { OptionPickerSheet } from '../../../components/OptionPickerSheet';
import { colors, ThemedIcon, useResolvedTheme } from '@vacationist/ui';
import { EntityCurrencyField } from '../../currencies/components/EntityCurrencyField';
import { initialActivityCurrency, useActivityCurrencyField } from '../../currencies/hooks/useActivityCurrencyField';
import { SwipeToDismiss } from '../../../components/SwipeToDismiss';
import { SheetScrollArea } from '../../../components/SheetScrollArea';
import { DiscardConfirmBar } from '../../../components/DiscardConfirmBar';
import { useDiscardGuard } from '../../../hooks/useDiscardGuard';
import { LinkPreviewCard } from '../../../components/LinkPreviewCard';
import { useLinkPreviewFetch } from '../../../hooks/useLinkPreviewFetch';
import { VotingDeadlineField } from '../../../components/VotingDeadlineField';

interface CreateActivitySheetProps {
  visible: boolean;
  onClose: () => void;
  onSubmit: (input: CreateActivityInput) => void;
  isPending: boolean;
  currency: Currency;
  tripStartDate: string | null;
  tripEndDate: string | null;
  isOrganizer?: boolean;
}

export function CreateActivitySheet({ visible, onClose, onSubmit, isPending, currency, tripStartDate, tripEndDate, isOrganizer = false }: CreateActivitySheetProps) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation('activities');
  const { t: tCommon } = useTranslation("common");
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';
  const schema = useMemo(
    () => createActivitySchemaForTrip(tripStartDate, tripEndDate),
    [tripStartDate, tripEndDate],
  );
  const hasTripDates = !!(tripStartDate && tripEndDate);
  const { control, handleSubmit, reset, watch, setValue, formState: { errors, isDirty, dirtyFields } } = useForm<CreateActivityInput>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: '',
      currency: initialActivityCurrency(currency),
      reservation_required: false,
      auto_close: false,
      blind_voting: false,
      voting_closes_at: null,
      is_mystery: false,
      mystery_hint: null,
      mystery_reveal_date: null,
      mystery_reveal_time: null,
      documents_enabled: false,
    },
  });
  const externalUrl = watch('external_url');
  const titleValue = watch('title');
  const isMystery = watch('is_mystery') ?? false;
  const { preview, isLoading: previewLoading, clearPreview } = useLinkPreviewFetch({
    url: externalUrl,
    enabled: visible,
  });

  useEffect(() => {
    if (visible && preview?.title && !titleValue?.trim() && !dirtyFields.title) {
      setValue('title', preview.title.slice(0, 100), { shouldDirty: true });
    }
  }, [visible, preview?.title, titleValue, dirtyFields.title, setValue]);
  const [categoryPickerVisible, setCategoryPickerVisible] = useState(false);
  const categoryOptions = ACTIVITY_CATEGORIES.map((cat) => ({ value: cat, label: t(`category.${cat}`, { defaultValue: cat }) }));
  // Mirrors CreateExpenseSheet's amountText pattern: the TextInput shows exactly what was typed
  // (sanitized), never a re-rendered `String(RHF number)` — binding display straight to the
  // parsed number drops a trailing "," or "." the moment it's typed, since parseFloat("116.")
  // rounds to 116 and the display collapses before the fractional digits can be entered.
  const [costText, setCostText] = useState('');

  const selectedCurrency = (watch('currency') || currency) as Currency;
  const currencyField = useActivityCurrencyField(selectedCurrency, (code) => setValue('currency', code));
  const votingClosesAt = watch('voting_closes_at');
  const deadlineError = !!(votingClosesAt && isDeadlinePassed(votingClosesAt));

  // Re-computed on every call (not a stale mount-time snapshot) so a currency picked for one
  // entry is reflected as the default for the very next one in the same sheet-open session.
  const resetValues = (): CreateActivityInput => ({
    title: '',
    currency: initialActivityCurrency(currency),
    reservation_required: false,
    auto_close: false,
    blind_voting: false,
    voting_closes_at: null,
    is_mystery: false,
    mystery_hint: null,
    mystery_reveal_date: null,
    mystery_reveal_time: null,
    documents_enabled: false,
  });

  const onValid = (data: CreateActivityInput) => {
    if (data.voting_closes_at && isDeadlinePassed(data.voting_closes_at)) return;
    const matchedPreview = preview && data.external_url && preview.url === data.external_url ? preview : null;
    onSubmit({ ...data, link_preview: matchedPreview });
    clearPreview();
    reset(resetValues());
    setCostText('');
  };

  const handleClose = () => {
    clearPreview();
    reset(resetValues());
    setCostText('');
    onClose();
  };

  const hasUnsavedInput = isDirty || costText !== '';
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

              {/* Category */}
              <View className="gap-xs">
                <Text className="text-label text-text-muted uppercase">{t('field.category')}</Text>
                <Controller
                  control={control}
                  name="category"
                  render={({ field: { onChange, value } }) => (
                    <>
                      <Pressable
                        onPress={() => setCategoryPickerVisible(true)}
                        className="bg-surface border border-border rounded-sm px-md py-sm flex-row items-center justify-between"
                        style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1, minHeight: 48 })}
                      >
                        <Text className={`text-body flex-1 ${value ? 'text-text-primary' : 'text-text-muted'}`}>
                          {value ? t(`category.${value}`, { defaultValue: value }) : t('field.categoryPlaceholder')}
                        </Text>
                        <ThemedIcon name="chevron-down" size={18} color={colors.textMuted} />
                      </Pressable>
                      <OptionPickerSheet
                        visible={categoryPickerVisible}
                        title={t('field.category')}
                        options={categoryOptions}
                        selectedValue={value ?? null}
                        onSelect={(v) => onChange(v ?? undefined)}
                        onClose={() => setCategoryPickerVisible(false)}
                        clearable
                      />
                    </>
                  )}
                />
              </View>

              {/* Date & time — disabled until parent trip has dates */}
              {hasTripDates ? (
                <>
                  <Controller
                    control={control}
                    name="activity_date"
                    render={({ field: { onChange, value } }) => (
                      <DateTimePickerField
                        label={t('field.date')}
                        mode="date"
                        value={value}
                        onChange={(v) => {
                          onChange(v);
                          // A date-less activity can't meaningfully carry a time of day.
                          if (v === null) {
                            setValue('start_time', null);
                            setValue('end_time', null);
                          }
                        }}
                        error={errors.activity_date?.message}
                        minimumDate={tripStartDate ? new Date(tripStartDate + 'T00:00:00') : undefined}
                        maximumDate={tripEndDate ? new Date(tripEndDate + 'T00:00:00') : undefined}
                        clearable
                      />
                    )}
                  />

                  {/* Time row */}
                  <View className="flex-row gap-sm">
                    <View className="flex-1">
                      <Controller
                        control={control}
                        name="start_time"
                        render={({ field: { onChange, value } }) => (
                          <DateTimePickerField
                            label={t('field.startTime')}
                            mode="time"
                            value={value}
                            onChange={onChange}
                            clearable
                          />
                        )}
                      />
                    </View>
                    <View className="flex-1">
                      <Controller
                        control={control}
                        name="end_time"
                        render={({ field: { onChange, value } }) => (
                          <DateTimePickerField
                            label={t('field.endTime')}
                            mode="time"
                            value={value}
                            onChange={onChange}
                            clearable
                          />
                        )}
                      />
                    </View>
                  </View>
                </>
              ) : (
                <View className="bg-surface border border-border rounded-sm px-md py-sm flex-row items-center gap-sm">
                  <ThemedIcon name="calendar-outline" size={16} color={colors.textMuted} />
                  <Text className="text-body-small text-text-muted flex-1">
                    {t('field.dateRequiresTripDates')}
                  </Text>
                </View>
              )}

              {/* Cost Estimate */}
              <View className="gap-xs">
                <Text className="text-label text-text-muted uppercase">{t('field.cost')} ({currencyField.currencySymbol})</Text>
                <View className="flex-row gap-xs">
                  <Controller
                    control={control}
                    name="cost_estimate"
                    render={({ field: { onChange } }) => (
                      <TextInput
                        className="flex-1 bg-surface border border-border rounded-sm px-md py-sm text-text-primary text-body"
                        placeholderTextColor={colors.textMuted}
                        placeholder="0.00"
                        value={costText}
                        onChangeText={(text) => {
                          const cleaned = sanitizeDecimalInput(text);
                          setCostText(cleaned);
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
                      placeholder="https://..."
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

              {/* Reservation Required */}
              <Controller
                control={control}
                name="reservation_required"
                render={({ field: { onChange, value } }) => (
                  <View className="flex-row items-center justify-between py-xs">
                    <Text className="text-body text-text-primary">{t('field.reservationRequired')}</Text>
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

              {/* Auto Close & Blind Voting — hidden for mystery activities (organizer-scheduled, no voting) */}
              {!isMystery && (
                <>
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

                  <View className="gap-xs">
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
                  </View>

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
                </>
              )}

              {/* Mystery Surprise Activity — any trip member (including guests) */}
              <View className="gap-sm">
                  <Controller
                    control={control}
                    name="is_mystery"
                    render={({ field: { onChange, value } }) => (
                      <View className="flex-row items-center justify-between py-xs">
                        <View className="flex-1 pr-sm">
                          <Text className="text-body text-text-primary">{t('field.mystery')}</Text>
                          <Text className="text-body-small text-text-muted">{t('field.mysteryHelper')}</Text>
                        </View>
                        <Switch
                          value={value ?? false}
                          onValueChange={(next) => {
                            onChange(next);
                            if (next) {
                              setValue('auto_close', false);
                              setValue('blind_voting', false);
                              setValue('voting_closes_at', null);
                            }
                          }}
                          trackColor={{ false: '#3E3E3E', true: isColorful ? colors.surface : colors.primary }}
                          thumbColor={isColorful ? colors.surfaceElevated : '#FFFFFF'}
                          ios_backgroundColor="#3E3E3E"
                        />
                      </View>
                    )}
                  />

                  {isMystery && (
                    <View className="bg-surface border border-border rounded-md p-md gap-sm">
                      <View className="gap-xs">
                        <Text className="text-label text-text-muted uppercase">{t('field.mysteryHintLabel')}</Text>
                        <Controller
                          control={control}
                          name="mystery_hint"
                          render={({ field: { onChange, onBlur, value } }) => (
                            <TextInput
                              className="bg-background border border-border rounded-sm px-md py-sm text-text-primary text-body"
                              placeholderTextColor={colors.textMuted}
                              placeholder={t('placeholder.mysteryHint')}
                              value={value ?? ''}
                              onChangeText={(txt) => onChange(txt || null)}
                              onBlur={onBlur}
                              maxLength={200}
                            />
                          )}
                        />
                      </View>

                      <View className="flex-row gap-sm">
                        <View className="flex-1">
                          <Controller
                            control={control}
                            name="mystery_reveal_date"
                            render={({ field: { onChange, value } }) => (
                              <DateTimePickerField
                                label={t('field.mysteryRevealDate')}
                                mode="date"
                                value={value ?? null}
                                onChange={(v) => onChange(v || null)}
                                minimumDate={tripStartDate ? new Date(tripStartDate + 'T00:00:00') : undefined}
                                maximumDate={tripEndDate ? new Date(tripEndDate + 'T00:00:00') : undefined}
                                clearable
                              />
                            )}
                          />
                        </View>
                        <View className="flex-1">
                          <Controller
                            control={control}
                            name="mystery_reveal_time"
                            render={({ field: { onChange, value } }) => (
                              <DateTimePickerField
                                label={t('field.mysteryRevealTime')}
                                mode="time"
                                value={value ?? null}
                                onChange={(v) => onChange(v || null)}
                                clearable
                              />
                            )}
                          />
                        </View>
                      </View>
                      <Text className="text-body-small text-text-muted">{t('field.mysteryRevealDefaultHint')}</Text>
                    </View>
                  )}
              </View>

              {/* Documents Enabled */}
              <Controller
                control={control}
                name="documents_enabled"
                render={({ field: { onChange, value } }) => (
                  <View className="flex-row items-center justify-between py-xs">
                    <Text className="text-body text-text-primary">{t('field.documentsEnabled')}</Text>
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
                disabled={isPending || deadlineError}
                className={`items-center py-sm rounded-md mt-sm ${
                  isPending || deadlineError ? 'bg-primary/50' : 'bg-primary'
                }`}
                style={({ pressed }) => ({ minHeight: 48, opacity: pressed ? 0.7 : 1 })}
              >
                <Text className="text-white text-body font-semibold" style={isColorful ? { color: colors.surface } : undefined}>
                  {tCommon('button.save')}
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
