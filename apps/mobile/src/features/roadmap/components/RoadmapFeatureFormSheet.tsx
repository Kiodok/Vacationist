import { useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Switch,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Button, Input, ThemedIcon, useThemeColors, useResolvedTheme } from '@vacationist/ui';
import {
  ROADMAP_DESCRIPTION_MAX_LENGTH,
  ROADMAP_STATUS,
  ROADMAP_TITLE_MAX_LENGTH,
  ROADMAP_VERSION_MAX_LENGTH,
  createRoadmapFeatureSchema,
} from '@vacationist/types';
import type {
  RoadmapFeature,
  RoadmapFeatureRequest,
  RoadmapStatus,
  SupportedLocale,
} from '@vacationist/types';
import { SwipeToDismiss } from '../../../components/SwipeToDismiss';
import { SheetScrollArea } from '../../../components/SheetScrollArea';
import { DiscardConfirmBar } from '../../../components/DiscardConfirmBar';
import { useDiscardGuard } from '../../../hooks/useDiscardGuard';
import { useToastStore } from '../../../stores/toastStore';
import { isMutationBusy } from '../../../utils/mutationStatus';
import {
  useCreateRoadmapFeature,
  useNotifyRoadmapRequester,
  useUpdateRoadmapFeature,
  useUpdateRoadmapFeatureRequestStatus,
} from '../hooks/useRoadmap';

interface RoadmapFeatureFormSheetProps {
  visible: boolean;
  editingFeature: RoadmapFeature | null;
  promotingRequest: RoadmapFeatureRequest | null;
  onClose: () => void;
}

export function RoadmapFeatureFormSheet({
  visible,
  editingFeature,
  promotingRequest,
  onClose,
}: RoadmapFeatureFormSheetProps) {
  const { t } = useTranslation('roadmap');
  const tc = useThemeColors();
  const isColorful = useResolvedTheme() === 'colorful';
  const insets = useSafeAreaInsets();
  const addToast = useToastStore((s) => s.addToast);

  const createMutation = useCreateRoadmapFeature();
  const updateMutation = useUpdateRoadmapFeature();
  const notifyMutation = useNotifyRoadmapRequester();
  const updateReqStatus = useUpdateRoadmapFeatureRequestStatus();

  const isEditing = !!editingFeature;

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [titleDe, setTitleDe] = useState('');
  const [descriptionDe, setDescriptionDe] = useState('');
  const [status, setStatus] = useState<RoadmapStatus>('idea');
  const [targetVersion, setTargetVersion] = useState('');
  const [sortOrder, setSortOrder] = useState('0');
  const [requesterEmail, setRequesterEmail] = useState('');
  const [requesterLocale, setRequesterLocale] = useState<SupportedLocale>('de');
  const [sendEmail, setSendEmail] = useState(false);

  const [initialSnap, setInitialSnap] = useState('');
  const [titleError, setTitleError] = useState('');
  const [descriptionError, setDescriptionError] = useState('');
  const [titleDeError, setTitleDeError] = useState('');
  const [descriptionDeError, setDescriptionDeError] = useState('');
  const [targetVersionError, setTargetVersionError] = useState('');
  const [sortOrderError, setSortOrderError] = useState('');
  const [requesterEmailError, setRequesterEmailError] = useState('');

  useEffect(() => {
    if (!visible) return;
    const isDeRequest = !editingFeature && promotingRequest?.locale === 'de';
    const nextTitle = editingFeature?.title ?? (isDeRequest ? '' : (promotingRequest?.title ?? ''));
    const nextDesc = editingFeature?.description ?? (isDeRequest ? '' : (promotingRequest?.description ?? ''));
    const nextTitleDe = editingFeature?.title_de ?? (isDeRequest ? (promotingRequest?.title ?? '') : '');
    const nextDescDe = editingFeature?.description_de ?? (isDeRequest ? (promotingRequest?.description ?? '') : '');
    const nextStatus: RoadmapStatus = editingFeature?.status ?? 'idea';
    const nextVersion = editingFeature?.target_version ?? '';
    const nextSort = String(editingFeature?.sort_order ?? 0);
    const nextReqEmail = promotingRequest?.requester_email ?? '';
    const nextReqLocale: SupportedLocale = promotingRequest?.locale ?? 'de';
    const nextSendEmail = Boolean(nextReqEmail);

    setTitle(nextTitle);
    setDescription(nextDesc);
    setTitleDe(nextTitleDe);
    setDescriptionDe(nextDescDe);
    setStatus(nextStatus);
    setTargetVersion(nextVersion);
    setSortOrder(nextSort);
    setRequesterEmail(nextReqEmail);
    setRequesterLocale(nextReqLocale);
    setSendEmail(nextSendEmail);
    setTitleError('');
    setDescriptionError('');
    setTitleDeError('');
    setDescriptionDeError('');
    setTargetVersionError('');
    setSortOrderError('');
    setRequesterEmailError('');
    setInitialSnap(
      JSON.stringify([
        nextTitle,
        nextDesc,
        nextTitleDe,
        nextDescDe,
        nextStatus,
        nextVersion,
        nextSort,
        nextReqEmail,
        nextReqLocale,
        nextSendEmail,
      ]),
    );
  }, [visible, editingFeature, promotingRequest]);

  const currentSnap = JSON.stringify([
    title,
    description,
    titleDe,
    descriptionDe,
    status,
    targetVersion,
    sortOrder,
    requesterEmail,
    requesterLocale,
    sendEmail,
  ]);
  const hasUnsavedInput = visible && initialSnap !== '' && currentSnap !== initialSnap;

  const handleClose = () => {
    onClose();
  };

  const { requestClose, swipeProps, discardConfirmVisible, confirmDiscard, cancelDiscard } =
    useDiscardGuard({
      visible,
      hasUnsavedInput,
      onClose: handleClose,
    });

  const busy =
    isMutationBusy(createMutation) ||
    isMutationBusy(updateMutation) ||
    isMutationBusy(notifyMutation) ||
    isMutationBusy(updateReqStatus);

  async function handleSave() {
    setTitleError('');
    setDescriptionError('');
    setTitleDeError('');
    setDescriptionDeError('');
    setTargetVersionError('');
    setSortOrderError('');
    setRequesterEmailError('');

    const rawSort = sortOrder.trim() || '0';
    if (!/^-?\d+$/.test(rawSort)) {
      setSortOrderError(t('admin.validationSortOrder'));
      return;
    }
    const parsedSort = Number.parseInt(rawSort, 10);
    if (!Number.isInteger(parsedSort) || parsedSort < -10000 || parsedSort > 10000) {
      setSortOrderError(t('admin.validationSortOrder'));
      return;
    }

    const emailToNotify = requesterEmail.trim().toLowerCase();
    if (!isEditing && sendEmail) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailToNotify || emailToNotify.length > 254 || !emailRegex.test(emailToNotify)) {
        setRequesterEmailError(t('admin.validationEmailInvalid'));
        return;
      }
    }

    const cleanedVersion = targetVersion.trim().replace(/^v/i, '').trim() || null;
    const parsed = createRoadmapFeatureSchema.safeParse({
      title: title.trim(),
      description: description.trim(),
      title_de: titleDe,
      description_de: descriptionDe,
      status,
      target_version: cleanedVersion,
      sort_order: parsedSort,
    });

    if (!parsed.success) {
      let showedFieldError = false;
      if (parsed.error.issues.some((i) => i.path[0] === 'title')) {
        setTitleError(t('request.validationTitleRequired'));
        showedFieldError = true;
      }
      if (parsed.error.issues.some((i) => i.path[0] === 'description')) {
        setDescriptionError(t('request.validationDescriptionRequired'));
        showedFieldError = true;
      }
      if (parsed.error.issues.some((i) => i.path[0] === 'title_de')) {
        setTitleDeError(t('admin.validationTitleDeMax'));
        showedFieldError = true;
      }
      if (parsed.error.issues.some((i) => i.path[0] === 'description_de')) {
        setDescriptionDeError(t('admin.validationDescriptionDeMax'));
        showedFieldError = true;
      }
      if (parsed.error.issues.some((i) => i.path[0] === 'target_version')) {
        setTargetVersionError(t('admin.validationTargetVersion'));
        showedFieldError = true;
      }
      if (parsed.error.issues.some((i) => i.path[0] === 'sort_order')) {
        setSortOrderError(t('admin.validationSortOrder'));
        showedFieldError = true;
      }
      if (!showedFieldError) {
        addToast('error', t('admin.saveError'));
      }
      return;
    }

    try {
      if (editingFeature) {
        await updateMutation.mutateAsync({ id: editingFeature.id, input: parsed.data });
        addToast('success', t('admin.updatedToast'));
        handleClose();
        return;
      }

      const created = await createMutation.mutateAsync(parsed.data);

      if (sendEmail && emailToNotify) {
        try {
          const result = await notifyMutation.mutateAsync({
            feature_id: created.id,
            requester_email: emailToNotify,
            locale: requesterLocale,
            request_id: promotingRequest?.id ?? null,
          });
          addToast(
            result.sent ? 'success' : 'error',
            result.sent ? t('admin.createdAndEmailedToast') : t('admin.createdEmailFailedToast'),
          );
        } catch {
          if (promotingRequest) {
            await updateReqStatus
              .mutateAsync({
                id: promotingRequest.id,
                status: 'approved',
                promotedFeatureId: created.id,
              })
              .catch(() => {});
          }
          addToast('error', t('admin.createdEmailFailedToast'));
        }
      } else {
        if (promotingRequest) {
          await updateReqStatus
            .mutateAsync({
              id: promotingRequest.id,
              status: 'approved',
              promotedFeatureId: created.id,
            })
            .catch(() => {});
        }
        addToast('success', t('admin.createdToast'));
      }

      handleClose();
    } catch {
      addToast('error', t('admin.saveError'));
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={requestClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        className="flex-1"
      >
        <SwipeToDismiss
          {...swipeProps}
          className="bg-surface-elevated rounded-t-lg px-md pt-md max-h-[92%]"
          style={{
            paddingBottom: Math.max(insets.bottom, 24),
            ...(Platform.OS === 'web' ? { maxWidth: 640, width: '100%', alignSelf: 'center' } : {}),
          }}
        >
          <View className="items-center mb-md">
            <View className="w-[36px] h-[4px] rounded-full bg-border" />
          </View>

          {discardConfirmVisible ? (
            <DiscardConfirmBar onCancel={cancelDiscard} onDiscard={confirmDiscard} />
          ) : (
            <>
              <View className="flex-row items-center justify-between mb-md">
                <Text className="text-heading-md text-text-primary">
                  {isEditing ? t('admin.editTitle') : t('admin.createTitle')}
                </Text>
                <Pressable onPress={requestClose} hitSlop={8} className="p-xs">
                  <ThemedIcon name="close" size={22} color={tc.textSecondary} />
                </Pressable>
              </View>

              <SheetScrollArea>
                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={{ gap: 14, paddingBottom: 8 }}
                >
                  <View className="gap-xs">
                    <Text className="text-label font-semibold text-text-primary">
                      {t('admin.fieldTitle')}
                    </Text>
                    <Input
                      value={title}
                      onChangeText={(text) => {
                        setTitle(text);
                        if (titleError) setTitleError('');
                      }}
                      maxLength={ROADMAP_TITLE_MAX_LENGTH}
                      error={titleError}
                    />
                  </View>

                  <View className="gap-xs">
                    <Text className="text-label font-semibold text-text-primary">
                      {t('admin.fieldDescription')}
                    </Text>
                    <Input
                      value={description}
                      onChangeText={(text) => {
                        setDescription(text);
                        if (descriptionError) setDescriptionError('');
                      }}
                      maxLength={ROADMAP_DESCRIPTION_MAX_LENGTH}
                      multiline
                      numberOfLines={4}
                      style={{ minHeight: 110, textAlignVertical: 'top' }}
                      error={descriptionError}
                    />
                  </View>

                  <View className="gap-xs">
                    <Text className="text-label font-semibold text-text-primary">
                      {t('admin.fieldTitleDe')}
                    </Text>
                    <Input
                      value={titleDe}
                      onChangeText={(text) => {
                        setTitleDe(text);
                        if (titleDeError) setTitleDeError('');
                      }}
                      placeholder={t('admin.fieldTitleDePlaceholder')}
                      maxLength={ROADMAP_TITLE_MAX_LENGTH}
                      error={titleDeError}
                    />
                  </View>

                  <View className="gap-xs">
                    <Text className="text-label font-semibold text-text-primary">
                      {t('admin.fieldDescriptionDe')}
                    </Text>
                    <Input
                      value={descriptionDe}
                      onChangeText={(text) => {
                        setDescriptionDe(text);
                        if (descriptionDeError) setDescriptionDeError('');
                      }}
                      placeholder={t('admin.fieldDescriptionDePlaceholder')}
                      maxLength={ROADMAP_DESCRIPTION_MAX_LENGTH}
                      multiline
                      numberOfLines={4}
                      style={{ minHeight: 110, textAlignVertical: 'top' }}
                      error={descriptionDeError}
                    />
                  </View>

                  <View className="gap-xs">
                    <Text className="text-label font-semibold text-text-primary">
                      {t('admin.fieldStatus')}
                    </Text>
                    <View className="flex-row flex-wrap gap-xs">
                      {ROADMAP_STATUS.map((s) => {
                        const selected = status === s;
                        return (
                          <Pressable
                            key={s}
                            onPress={() => setStatus(s)}
                            className="px-md py-xs rounded-full"
                            style={{
                              backgroundColor: selected ? tc.primary : tc.surface,
                              borderColor: selected ? tc.primary : tc.border,
                              borderWidth: 1,
                            }}
                          >
                            <Text
                              className="text-body-small font-semibold"
                              style={{
                                color: selected
                                  ? (isColorful ? tc.surface : '#FFFFFF')
                                  : tc.textPrimary,
                              }}
                            >
                              {t(`status.${s}`)}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>

                  <View className="flex-row gap-sm">
                    <View style={{ flex: 2 }} className="gap-xs">
                      <Text className="text-label font-semibold text-text-primary">
                        {t('admin.fieldTargetVersion')}
                      </Text>
                      <Input
                        value={targetVersion}
                        onChangeText={(text) => {
                          setTargetVersion(text);
                          if (targetVersionError) setTargetVersionError('');
                        }}
                        placeholder={t('admin.fieldTargetVersionPlaceholder')}
                        maxLength={ROADMAP_VERSION_MAX_LENGTH}
                        autoCapitalize="none"
                        error={targetVersionError}
                      />
                    </View>
                    <View style={{ flex: 1 }} className="gap-xs">
                      <Text className="text-label font-semibold text-text-primary">
                        {t('admin.fieldSortOrder')}
                      </Text>
                      <Input
                        value={sortOrder}
                        onChangeText={(text) => {
                          setSortOrder(text);
                          if (sortOrderError) setSortOrderError('');
                        }}
                        keyboardType="numeric"
                        error={sortOrderError}
                      />
                    </View>
                  </View>

                  {!isEditing && (
                    <View
                      className="p-sm rounded-md gap-sm"
                      style={{ backgroundColor: tc.surface, borderWidth: 1, borderColor: tc.border }}
                    >
                      <View className="gap-xs">
                        <Text className="text-label font-semibold text-text-primary">
                          {t('admin.fieldRequesterEmail')}
                        </Text>
                        <Input
                          value={requesterEmail}
                          onChangeText={(text) => {
                            setRequesterEmail(text);
                            if (requesterEmailError) setRequesterEmailError('');
                            if (!text.trim()) {
                              setSendEmail(false);
                            } else if (!requesterEmail.trim()) {
                              setSendEmail(true);
                            }
                          }}
                          placeholder="user@example.com"
                          keyboardType="email-address"
                          autoCapitalize="none"
                          maxLength={254}
                          error={requesterEmailError}
                        />
                      </View>

                      <View className="flex-row items-center justify-between gap-sm">
                        <Text className="text-body-small text-text-primary">
                          {t('admin.fieldRequesterLocale')}
                        </Text>
                        <View className="flex-row gap-xs">
                          {(['de', 'en'] as const).map((loc) => {
                            const selected = requesterLocale === loc;
                            return (
                              <Pressable
                                key={loc}
                                onPress={() => setRequesterLocale(loc)}
                                className="px-sm py-[4px] rounded-full"
                                style={{
                                  backgroundColor: selected ? tc.primary : tc.background,
                                  borderColor: selected ? tc.primary : tc.border,
                                  borderWidth: 1,
                                }}
                              >
                                <Text
                                  className="text-caption font-semibold uppercase"
                                  style={{
                                    color: selected
                                      ? (isColorful ? tc.surface : '#FFFFFF')
                                      : tc.textPrimary,
                                  }}
                                >
                                  {loc}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      </View>

                      <View className="flex-row items-center justify-between gap-sm">
                        <Text className="text-body-small text-text-primary flex-1">
                          {t('admin.sendRequesterEmail')}
                        </Text>
                        <Switch
                          value={sendEmail}
                          onValueChange={setSendEmail}
                          disabled={!requesterEmail.trim()}
                          trackColor={{ false: tc.border, true: tc.primary }}
                          thumbColor={isColorful ? tc.surface : '#FFFFFF'}
                        />
                      </View>
                    </View>
                  )}

                  <View className="flex-row gap-sm mt-xs">
                    <View style={{ flex: 1 }}>
                      <Button
                        label={t('request.cancel')}
                        variant="secondary"
                        onPress={requestClose}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Button
                        label={isEditing ? t('admin.save') : t('admin.create')}
                        onPress={handleSave}
                        loading={busy}
                        disabled={busy}
                      />
                    </View>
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
