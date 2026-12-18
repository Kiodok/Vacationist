import { useEffect } from 'react';
import { View, Text, Pressable, Modal, TextInput, KeyboardAvoidingView, ScrollView, Keyboard } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { updateLostFoundCaseSchema, type UpdateLostFoundCaseInput, type LostFoundCase, LOST_FOUND_CASE_TYPE, type LostFoundCaseType } from '@vacationist/types';
import type { TripMemberWithUser } from '@vacationist/api';
import { colors, useResolvedTheme } from '@vacationist/ui';
import { SwipeToDismiss } from '../../../components/SwipeToDismiss';
import { SheetScrollArea } from '../../../components/SheetScrollArea';
import { DiscardConfirmBar } from '../../../components/DiscardConfirmBar';
import { useDiscardGuard } from '../../../hooks/useDiscardGuard';

interface EditLostFoundCaseSheetProps {
  visible: boolean;
  lostFoundCase: LostFoundCase | null;
  members: TripMemberWithUser[];
  currentUserId: string | undefined;
  onClose: () => void;
  onSubmit: (caseId: string, input: UpdateLostFoundCaseInput) => void;
  isPending: boolean;
}

const CASE_TYPE_ICONS: Record<LostFoundCaseType, string> = {
  lost_unknown: '❓',
  lost_known: '🔎',
  found_unknown: '📦',
  found_owner_known: '✅',
};

export function EditLostFoundCaseSheet({ visible, lostFoundCase: c, members, currentUserId, onClose, onSubmit, isPending }: EditLostFoundCaseSheetProps) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation('stuff');
  const { t: tCommon } = useTranslation('common');
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';

  const { control, handleSubmit, reset, watch, setValue, formState: { errors, isDirty } } = useForm<UpdateLostFoundCaseInput>({
    resolver: zodResolver(updateLostFoundCaseSchema),
    defaultValues: {
      title: c?.title ?? '',
      description: c?.description ?? null,
      case_type: c?.case_type ?? 'lost_unknown',
      target_user: c?.target_user ?? null,
    },
  });

  useEffect(() => {
    if (visible && c) {
      reset({
        title: c.title,
        description: c.description ?? null,
        case_type: c.case_type,
        target_user: c.target_user ?? null,
      });
    }
  }, [visible, c?.id]);

  const selectedCaseType = watch('case_type');
  const needsTargetUser = selectedCaseType === 'lost_known' || selectedCaseType === 'found_owner_known';
  const otherMembers = members.filter((m) => m.user_id !== currentUserId);

  const caseTypeLabels: Record<LostFoundCaseType, string> = {
    lost_unknown: t('caseType.lostUnknown'),
    lost_known: t('caseType.lostKnown'),
    found_unknown: t('caseType.foundUnknown'),
    found_owner_known: t('caseType.foundOwnerKnown'),
  };

  const onValid = (data: UpdateLostFoundCaseInput) => {
    if (!c) return;
    Keyboard.dismiss();
    onSubmit(c.id, data);
  };

  // The prefill effect above re-syncs the form from `c` on every open, so closing needs no
  // extra local reset of its own.
  const handleClose = () => {
    onClose();
  };

  const hasUnsavedInput = isDirty;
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
              <Text className="text-heading-m text-text-primary">{t('action.edit')}</Text>
              <Pressable onPress={requestClose} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
                <Text className="text-text-secondary text-body">{tCommon('button.cancel')}</Text>
              </Pressable>
            </View>

            <SheetScrollArea>
            <ScrollView showsVerticalScrollIndicator={false}>
              <View className="gap-md">
                {/* Case type picker */}
                <View className="gap-xs">
                  <Text className="text-label text-text-muted uppercase">{t('field.caseType')}</Text>
                  <View className="flex-row flex-wrap gap-xs">
                    {LOST_FOUND_CASE_TYPE.map((type) => {
                      const isSelected = selectedCaseType === type;
                      return (
                        <Pressable
                          key={type}
                          onPress={() => {
                            setValue('case_type', type);
                            const newNeedsTarget = type === 'lost_known' || type === 'found_owner_known';
                            if (!newNeedsTarget) setValue('target_user', null);
                          }}
                          className={`flex-row items-center gap-xs px-md py-sm rounded-full ${isSelected ? 'bg-primary' : 'bg-surface border border-border'}`}
                          style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
                        >
                          <Text>{CASE_TYPE_ICONS[type]}</Text>
                          <Text className={`text-body-small font-medium ${isSelected ? 'text-white' : 'text-text-secondary'}`}>
                            {caseTypeLabels[type]}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                {/* Target user picker (only for known cases) */}
                {needsTargetUser && otherMembers.length > 0 && (
                  <View className="gap-xs">
                    <Text className="text-label text-text-muted uppercase">{t('field.targetMember')}</Text>
                    <Controller
                      control={control}
                      name="target_user"
                      render={({ field: { value } }) => (
                        <View className="flex-row flex-wrap gap-xs">
                          {otherMembers.map((m) => {
                            const isSelected = value === m.user_id;
                            return (
                              <Pressable
                                key={m.user_id}
                                onPress={() => setValue('target_user', isSelected ? null : m.user_id)}
                                className={`px-md py-sm rounded-full ${isSelected ? 'bg-primary' : 'bg-surface border border-border'}`}
                                style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
                              >
                                <Text className={`text-body-small font-medium ${isSelected ? 'text-white' : 'text-text-secondary'}`}>
                                  {m.user.name}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      )}
                    />
                  </View>
                )}

                {/* Title */}
                <View className="gap-xs">
                  <Text className="text-label text-text-muted uppercase">{t('field.title')} *</Text>
                  <Controller
                    control={control}
                    name="title"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        className="bg-surface border border-border rounded-sm px-md py-sm text-text-primary text-body"
                        placeholderTextColor="#5C5C5C"
                        placeholder={t('placeholder.caseTitle')}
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
                        placeholder={t('placeholder.description')}
                        value={value ?? ''}
                        onChangeText={(v) => onChange(v || null)}
                        onBlur={onBlur}
                        maxLength={1000}
                        multiline
                        numberOfLines={4}
                      />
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
