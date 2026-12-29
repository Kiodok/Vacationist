import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, TextInput } from 'react-native';
import { ScrollView } from '@vacationist/ui';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { onlineManager } from '@tanstack/react-query';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { Button, Input, ThemedIcon, useThemeColors, useResolvedTheme } from '@vacationist/ui';
import { createTripSchema, TRIP_DESCRIPTION_MAX_LENGTH } from '@vacationist/types';
import type { CreateTripInput } from '@vacationist/types';
import { i18n } from '@vacationist/i18n';
import {
  DELETED_USER_ID,
  formatCurrency,
  buildCalculatorNotes,
} from '@vacationist/utils';
import { useCreateTrip, useTrip } from '../../src/features/trips/hooks/useTrips';
import { resumeCalculatorImport, clearPendingCalculatorImport, type PendingImport } from '../../src/features/trips/utils/calculatorImport';
import { useTripMembers } from '../../src/features/trips/hooks/useMembers';
import { useAuthStore } from '../../src/stores/authStore';
import { useCurrencies } from '../../src/features/currencies/hooks/useCurrencies';
import { useInviteUsersToTrip } from '../../src/features/trips/hooks/useInvites';
import { InvitePeopleSection } from '../../src/features/trips/components/InvitePeopleSection';
import { DestinationField } from '../../src/features/trips/components/DestinationField';
import { DateTimePickerField } from '../../src/components/DateTimePickerField';
import { getDeviceTimezone } from '../../src/utils/deviceTimezone';
import { isMutationBusy } from '../../src/utils/mutationStatus';
import { useToastStore } from '../../src/stores/toastStore';

export default function CreateTripScreen() {
  const { t } = useTranslation('trips');
  const router = useRouter();
  const { fromTripId, import: importParam } = useLocalSearchParams<{ fromTripId?: string; import?: string }>();
  const currentUserId = useAuthStore((s) => s.user?.id);
  const { data: sourceTrip } = useTrip(fromTripId ?? '');
  const { data: sourceMembers } = useTripMembers(fromTripId ?? '');
  const prefilledRef = useRef(false);
  const authReady = useAuthStore((s) => !s.isLoading && s.hasSession && !s.offlineReauthRequired);
  const submitting = useRef(false);
  const [pending, setPending] = useState<PendingImport | null>(null);
  const importedCalc = pending?.payload;
  const createTrip = useCreateTrip();
  const inviteUsersToTrip = useInviteUsersToTrip();
  const [showCurrencyPicker, setShowCurrencyPicker] = useState(false);
  const [currencyQuery, setCurrencyQuery] = useState('');
  const [selectedInviteeIds, setSelectedInviteeIds] = useState<string[]>([]);
  const { data: currencies = [] } = useCurrencies();
  const theme = useResolvedTheme();
  const colors = useThemeColors();
  const isColorful = theme === 'colorful';

  const filteredCurrencies = currencyQuery.trim()
    ? currencies.filter(
        (c) =>
          c.code.toLowerCase().includes(currencyQuery.trim().toLowerCase()) ||
          c.name.toLowerCase().includes(currencyQuery.trim().toLowerCase()),
      )
    : currencies;

  const { control, handleSubmit, watch, setValue, getValues, formState: { errors, isSubmitting } } = useForm<CreateTripInput>({
    resolver: zodResolver(createTripSchema),
    defaultValues: {
      title: '',
      description: '',
      destination_name: null,
      destination_slug: null,
      destination_country_code: null,
      start_date: null,
      end_date: null,
      budget_per_person: null,
      base_currency: 'EUR',
      // Fallback for server-side reminders and mystery reveals.
      timezone: getDeviceTimezone(),
    },
  });

  const baseCurrency = watch('base_currency');
  const destinationName = watch('destination_name') ?? null;
  const destinationSlug = watch('destination_slug') ?? null;
  const destinationCountryCode = watch('destination_country_code') ?? null;

  const sourceMemberNames = useMemo(() => {
    const map: Record<string, string> = {};
    for (const m of sourceMembers ?? []) {
      map[m.user_id] = m.user.name;
    }
    return map;
  }, [sourceMembers]);

  useEffect(() => {
    if (!fromTripId || prefilledRef.current || !sourceTrip || !sourceMembers) return;
    prefilledRef.current = true;
    const crewIds = sourceMembers
      .map((m) => m.user_id)
      .filter((uid) => uid !== currentUserId && uid !== DELETED_USER_ID)
      .slice(0, 20);
    setSelectedInviteeIds(crewIds);
    setValue('base_currency', sourceTrip.base_currency);
  }, [fromTripId, sourceTrip, sourceMembers, currentUserId, setValue]);

  useEffect(() => {
    if (!authReady || !currentUserId || fromTripId) return;
    const record = resumeCalculatorImport(currentUserId, importParam);
    if (!record) return;
    setPending(record);
    const { payload } = record;
    if (payload.title) {
      setValue('title', payload.title.slice(0, 100));
    }
    setValue('base_currency', payload.currency);
    if (payload.budget_per_person != null && payload.budget_per_person > 0) {
      setValue('budget_per_person', Math.round(payload.budget_per_person * 100) / 100);
    }
  }, [authReady, currentUserId, fromTripId, importParam, setValue]);

  async function onSubmit(data: CreateTripInput) {
    // Creating a trip is deliberately NOT queueable: it fans out into membership, RLS and the example-trip
    // trigger, and the screen needs the new trip's id to navigate. Attempting it offline used to leave this
    // page open with no outcome and a stack of "could not be saved" toasts on reconnect — say so up front.
    if (!onlineManager.isOnline()) {
      useToastStore.getState().addToast('warning', t('toast.createNeedsConnection'));
      return;
    }
    if (submitting.current || !authReady || !currentUserId) return;
    submitting.current = true;
    try {
      const lang = i18n.language?.split('-')[0] === 'de' ? 'de' : 'en';
      const calculator = pending && importedCalc ? {
        id: pending.id,
        payload: importedCalc,
        notes: buildCalculatorNotes(importedCalc, t(importedCalc.source === 'split'
          ? 'create.importSplitNoteTitle' : 'create.importBudgetNoteTitle'), lang),
        expenseMetadata: importedCalc.source === 'split' ? importedCalc.expenses.map((exp) =>
          t('create.importSplitExpenseMeta', {
            paidBy: exp.paidBy, splitAmong: exp.splitAmong.join(', '),
          }).slice(0, 500).replace(/[\uD800-\uDBFF]$/, '')) : [],
      } : undefined;
      const trip = await createTrip.mutateAsync({ ...data, calculator });
      if (pending) clearPendingCalculatorImport(pending.id);
      if (selectedInviteeIds.length > 0) {
        try {
          await inviteUsersToTrip.mutateAsync({ tripId: trip.id, userIds: selectedInviteeIds });
        } catch {
          // onError toast already shown by the mutation — never block navigation on this.
        }
      }
      router.replace({ pathname: '/trip/[id]', params: { id: trip.id } } as never);
    } catch {
      submitting.current = false; // Failed saves keep the same import ID for retry.
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-row items-center px-md pt-md pb-sm gap-md">
        <Pressable onPress={() => router.back()} className="p-xs">
          <ThemedIcon name="arrow-back" size={24} color={colors.textPrimary} />
        </Pressable>
        <Text className="text-heading-l text-text-primary flex-1">{t('create.title')}</Text>
      </View>

      <ScrollView contentContainerClassName="px-md pb-3xl gap-md">
        {fromTripId && sourceTrip ? (
          <View className="bg-primary/10 border border-primary/20 rounded-md px-md py-sm flex-row items-center gap-sm">
            <ThemedIcon name="sparkles-outline" size={18} color={colors.primary} />
            <Text className="text-body-small text-text-primary flex-1">
              {t('create.sparkBanner', { trip: sourceTrip.title })}
            </Text>
          </View>
        ) : null}

        {importedCalc ? (
          <View className="bg-primary/10 border border-primary/25 rounded-md px-md py-sm flex-row items-start gap-sm">
            <ThemedIcon name="calculator-outline" size={18} color={colors.primary} />
            <View className="flex-1 gap-xs">
              <Text className="text-body-small font-semibold text-text-primary">
                {importedCalc.source === 'split'
                  ? t('create.importSplitTitle')
                  : t('create.importBudgetTitle')}
              </Text>
              <Text className="text-body-small text-text-secondary">
                {importedCalc.source === 'split'
                  ? t('create.importSplitSummary', {
                      count: importedCalc.expenses.length,
                      total: formatCurrency(
                        importedCalc.expenses.reduce((s, e) => s + e.amount, 0),
                        importedCalc.currency,
                      ),
                      perPerson: formatCurrency(
                        importedCalc.budget_per_person ??
                          importedCalc.expenses.reduce((s, e) => s + e.amount, 0) /
                            Math.max(1, importedCalc.people.length),
                        importedCalc.currency,
                      ),
                    })
                  : t('create.importBudgetSummary', {
                      travelers: importedCalc.travelers,
                      nights: importedCalc.nights,
                      perPerson: formatCurrency(importedCalc.budget_per_person, importedCalc.currency),
                    })}
              </Text>
              {baseCurrency !== importedCalc.currency && (
                <Text className="text-body-small text-text-secondary">
                  {t('create.importCurrencyNotice', { original: importedCalc.currency, currency: baseCurrency })}
                </Text>
              )}
            </View>
            <Pressable
              disabled={isSubmitting}
              onPress={() => {
                if (pending) clearPendingCalculatorImport(pending.id);
                setPending(null);
                if (getValues('title') === importedCalc.title) setValue('title', '');
                if (baseCurrency === importedCalc.currency) {
                  setValue('base_currency', 'EUR');
                  if (getValues('budget_per_person') === importedCalc.budget_per_person) {
                    setValue('budget_per_person', null);
                  }
                }
              }}
              hitSlop={8}
              accessibilityLabel={t('create.importDismiss')}
              className="p-xs"
            >
              <ThemedIcon name="close" size={16} color={colors.textMuted} />
            </Pressable>
          </View>
        ) : null}

        <Controller
          control={control}
          name="title"
          render={({ field: { onChange, onBlur, value } }) => (
            <Input
              label={t('field.tripName')}
              required
              placeholder={t('create.namePlaceholder')}
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              error={errors.title?.message}
              autoCapitalize="sentences"
            />
          )}
        />

        <Controller
          control={control}
          name="description"
          render={({ field: { onChange, onBlur, value } }) => (
            <Input
              label={t('field.description')}
              placeholder={t('create.descriptionPlaceholder')}
              value={value ?? ''}
              onChangeText={onChange}
              onBlur={onBlur}
              error={errors.description?.message}
              multiline
              numberOfLines={3}
              maxLength={TRIP_DESCRIPTION_MAX_LENGTH}
            />
          )}
        />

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
        />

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

        <View className="flex-row gap-md">
          <View className="flex-1">
            <Controller
              control={control}
              name="budget_per_person"
              render={({ field: { onChange, onBlur, value } }) => (
                <Input
                  label={t('field.budget')}
                  placeholder={t('create.budgetPlaceholder')}
                  value={value != null ? String(value) : ''}
                  onChangeText={(text) => {
                    const num = parseFloat(text.replace(',', '.'));
                    onChange(isNaN(num) ? null : num);
                  }}
                  onBlur={onBlur}
                  error={errors.budget_per_person?.message}
                  keyboardType="decimal-pad"
                />
              )}
            />
          </View>
          <View className="flex-1">
            <Controller
              control={control}
              name="base_currency"
              render={({ field: { value, onChange } }) => (
                <View className="gap-sm">
                  <Text className="text-label text-text-secondary uppercase">
                    {t('field.currency')}<Text className="text-danger"> *</Text>
                  </Text>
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
                            onPress={() => {
                              if (importedCalc && c.code !== value) {
                                setValue('budget_per_person', c.code === importedCalc.currency
                                  ? importedCalc.budget_per_person ?? null : null);
                              }
                              onChange(c.code);
                              setShowCurrencyPicker(false);
                              setCurrencyQuery('');
                            }}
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
                </View>
              )}
            />
          </View>
        </View>

        <InvitePeopleSection
          selectedUserIds={selectedInviteeIds}
          onChange={setSelectedInviteeIds}
          initialNames={sourceMemberNames}
        />

        <View className="mt-md">
          <Button
            label={t('create.submit')}
            disabled={!authReady || !currentUserId}
            onPress={() => { void handleSubmit(onSubmit)(); }}
            loading={isSubmitting || isMutationBusy(createTrip) || isMutationBusy(inviteUsersToTrip)}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
