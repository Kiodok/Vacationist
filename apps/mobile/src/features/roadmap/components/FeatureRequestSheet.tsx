import { useEffect, useRef, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Pressable,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Button, Input, ThemedIcon, useThemeColors } from '@vacationist/ui';
import {
  ROADMAP_DESCRIPTION_MAX_LENGTH,
  ROADMAP_TITLE_MAX_LENGTH,
  isGuest,
  submitFeatureRequestSchema,
} from '@vacationist/types';
import { RoadmapAuthRequiredError, RoadmapRateLimitError } from '@vacationist/api';
import type { SupportedLocale } from '@vacationist/types';
import { SwipeToDismiss } from '../../../components/SwipeToDismiss';
import { SheetScrollArea } from '../../../components/SheetScrollArea';
import { DiscardConfirmBar } from '../../../components/DiscardConfirmBar';
import { useDiscardGuard } from '../../../hooks/useDiscardGuard';
import { useAuthStore } from '../../../stores/authStore';
import { useToastStore } from '../../../stores/toastStore';
import { isMutationBusy } from '../../../utils/mutationStatus';
import { GuestUpgradeSheet } from '../../profile/components/GuestUpgradeSheet';
import { savePostAuthRedirect } from '../utils/postAuthRedirect';
import { useSubmitFeatureRequest } from '../hooks/useRoadmap';

interface FeatureRequestSheetProps {
  visible: boolean;
  onClose: () => void;
}

export function FeatureRequestSheet({ visible, onClose }: FeatureRequestSheetProps) {
  const { t, i18n } = useTranslation('roadmap');
  const tc = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const hasSession = useAuthStore((s) => s.hasSession);
  const user = useAuthStore((s) => s.user);
  const addToast = useToastStore((s) => s.addToast);
  const submitMutation = useSubmitFeatureRequest();

  const isGuestUser = hasSession && !!user && isGuest(user);
  const isRegisteredUser = hasSession && !!user && !isGuest(user);

  const defaultEmail = isRegisteredUser && user.email ? user.email : '';
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [email, setEmail] = useState(defaultEmail);
  const [website, setWebsite] = useState('');
  const [titleError, setTitleError] = useState('');
  const [descriptionError, setDescriptionError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [upgradeSheetVisible, setUpgradeSheetVisible] = useState(false);

  const prevVisibleRef = useRef(false);
  useEffect(() => {
    if (visible && !prevVisibleRef.current) {
      setTitle('');
      setDescription('');
      setEmail(defaultEmail);
      setWebsite('');
      setTitleError('');
      setDescriptionError('');
      setEmailError('');
    }
    prevVisibleRef.current = visible;
  }, [visible, defaultEmail]);

  // Hydrate email asynchronously once profile loads without wiping an in-progress draft.
  useEffect(() => {
    if (visible && defaultEmail && !email) {
      setEmail(defaultEmail);
    }
  }, [visible, defaultEmail, email]);

  const hasUnsavedInput =
    isRegisteredUser &&
    (title.trim().length > 0 ||
      description.trim().length > 0 ||
      email.trim() !== defaultEmail);

  const handleClose = () => {
    setTitle('');
    setDescription('');
    setEmail(defaultEmail);
    setWebsite('');
    setTitleError('');
    setDescriptionError('');
    setEmailError('');
    onClose();
  };

  const { requestClose, swipeProps, discardConfirmVisible, confirmDiscard, cancelDiscard } =
    useDiscardGuard({
      visible,
      hasUnsavedInput,
      onClose: handleClose,
    });

  function handleSignInPress() {
    if (Platform.OS === 'web') {
      savePostAuthRedirect('/roadmap?request=1');
    }
    handleClose();
    router.push('/(auth)/login' as never);
  }

  async function handleSubmit() {
    setTitleError('');
    setDescriptionError('');
    setEmailError('');

    const trimmedTitle = title.trim();
    const trimmedDesc = description.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedTitle) {
      setTitleError(t('request.validationTitleRequired'));
      return;
    }
    if (!trimmedDesc) {
      setDescriptionError(t('request.validationDescriptionRequired'));
      return;
    }

    const locale: SupportedLocale = i18n.language?.startsWith('de') ? 'de' : 'en';
    const parsed = submitFeatureRequestSchema.safeParse({
      title: trimmedTitle,
      description: trimmedDesc,
      requester_email: trimmedEmail,
      locale,
      website,
    });

    if (!parsed.success) {
      const emailIssue = parsed.error.issues.find((i) => i.path[0] === 'requester_email');
      if (emailIssue) {
        setEmailError(t('request.validationEmailInvalid'));
        return;
      }
      addToast('error', t('request.submitError'));
      return;
    }

    try {
      await submitMutation.mutateAsync(parsed.data);
      addToast('success', t('request.successToast'));
      handleClose();
    } catch (err) {
      if (err instanceof RoadmapAuthRequiredError) {
        addToast('error', t('request.authRequiredError'));
      } else if (err instanceof RoadmapRateLimitError) {
        addToast('error', t('request.rateLimitError'));
      } else {
        addToast('error', t('request.submitError'));
      }
    }
  }

  return (
    <>
      <Modal visible={visible && !upgradeSheetVisible} transparent animationType="slide" onRequestClose={requestClose}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          className="flex-1"
        >
          <SwipeToDismiss
            {...swipeProps}
            className="bg-surface-elevated rounded-t-lg px-md pt-md max-h-[90%]"
            style={{
              paddingBottom: Math.max(insets.bottom, 24),
              ...(Platform.OS === 'web' ? { maxWidth: 600, width: '100%', alignSelf: 'center' } : {}),
            }}
          >
            <View className="items-center mb-md">
              <View className="w-[36px] h-[4px] rounded-full bg-border" />
            </View>

            {!isRegisteredUser ? (
              <View className="gap-md">
                <View className="flex-row items-start justify-between gap-sm">
                  <View className="flex-1 gap-xs">
                    <View className="flex-row items-center gap-xs">
                      <ThemedIcon name="lock-closed-outline" size={20} color={tc.primary} />
                      <Text className="text-heading-md text-text-primary">
                        {isGuestUser ? t('request.upgradeTitle') : t('request.signInTitle')}
                      </Text>
                    </View>
                    <Text className="text-body-small text-text-secondary">
                      {isGuestUser ? t('request.upgradeBody') : t('request.signInBody')}
                    </Text>
                  </View>
                  <Pressable
                    onPress={handleClose}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={t('request.cancel')}
                    className="p-xs"
                  >
                    <ThemedIcon name="close" size={22} color={tc.textSecondary} />
                  </Pressable>
                </View>

                <View className="flex-row gap-sm">
                  <View style={{ flex: 1 }}>
                    <Button
                      label={t('request.cancel')}
                      variant="secondary"
                      onPress={handleClose}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Button
                      label={isGuestUser ? t('request.upgradeCta') : t('request.signInCta')}
                      onPress={isGuestUser ? () => setUpgradeSheetVisible(true) : handleSignInPress}
                    />
                  </View>
                </View>
              </View>
            ) : discardConfirmVisible ? (
              <DiscardConfirmBar onCancel={cancelDiscard} onDiscard={confirmDiscard} />
            ) : (
              <>
                <View className="flex-row items-start justify-between gap-sm mb-md">
                  <View className="flex-1 gap-[2px]">
                    <View className="flex-row items-center gap-xs">
                      <ThemedIcon name="color-wand-outline" size={20} color={tc.primary} />
                      <Text className="text-heading-md text-text-primary">{t('request.title')}</Text>
                    </View>
                    <Text className="text-body-small text-text-secondary">
                      {t('request.subtitle')}
                    </Text>
                  </View>
                  <Pressable
                    onPress={requestClose}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={t('request.cancel')}
                    className="p-xs"
                  >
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
                      <View className="flex-row justify-between items-center">
                        <Text className="text-label font-semibold text-text-primary">
                          {t('request.fieldTitle')}
                        </Text>
                        <Text className="text-caption text-text-muted">
                          {title.length}/{ROADMAP_TITLE_MAX_LENGTH}
                        </Text>
                      </View>
                      <Input
                        value={title}
                        onChangeText={(text) => {
                          setTitle(text);
                          if (titleError) setTitleError('');
                        }}
                        placeholder={t('request.fieldTitlePlaceholder')}
                        maxLength={ROADMAP_TITLE_MAX_LENGTH}
                        error={titleError}
                      />
                    </View>

                    <View className="gap-xs">
                      <View className="flex-row justify-between items-center">
                        <Text className="text-label font-semibold text-text-primary">
                          {t('request.fieldDescription')}
                        </Text>
                        <Text className="text-caption text-text-muted">
                          {description.length}/{ROADMAP_DESCRIPTION_MAX_LENGTH}
                        </Text>
                      </View>
                      <Input
                        value={description}
                        onChangeText={(text) => {
                          setDescription(text);
                          if (descriptionError) setDescriptionError('');
                        }}
                        placeholder={t('request.fieldDescriptionPlaceholder')}
                        maxLength={ROADMAP_DESCRIPTION_MAX_LENGTH}
                        multiline
                        numberOfLines={4}
                        style={{ minHeight: 110, textAlignVertical: 'top' }}
                        error={descriptionError}
                      />
                    </View>

                    <View className="gap-xs">
                      <Text className="text-label font-semibold text-text-primary">
                        {t('request.fieldEmail')}
                      </Text>
                      <Input
                        value={email}
                        onChangeText={(text) => {
                          setEmail(text);
                          if (emailError) setEmailError('');
                        }}
                        placeholder={t('request.fieldEmailPlaceholder')}
                        keyboardType="email-address"
                        autoCapitalize="none"
                        autoComplete="email"
                        maxLength={254}
                        error={emailError}
                      />
                      <Text className="text-caption text-text-muted">
                        {t('request.emailHint')}
                      </Text>
                    </View>

                    {Platform.OS === 'web' && (
                      <View
                        pointerEvents="none"
                        accessible={false}
                        accessibilityElementsHidden
                        importantForAccessibility="no-hide-descendants"
                        style={{
                          position: 'absolute',
                          left: -9999,
                          width: 1,
                          height: 1,
                          opacity: 0,
                          overflow: 'hidden',
                        }}
                      >
                        <TextInput
                          value={website}
                          onChangeText={setWebsite}
                          autoComplete="off"
                          autoCapitalize="none"
                          autoCorrect={false}
                          tabIndex={-1}
                          aria-hidden
                        />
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
                          label={t('request.submit')}
                          onPress={handleSubmit}
                          loading={isMutationBusy(submitMutation)}
                          disabled={isMutationBusy(submitMutation)}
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

      <GuestUpgradeSheet
        visible={upgradeSheetVisible}
        onClose={() => setUpgradeSheetVisible(false)}
        postAuthRedirect="/roadmap?request=1"
      />
    </>
  );
}
