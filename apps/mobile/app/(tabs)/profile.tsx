import { useState, useEffect, useRef, useCallback } from 'react';
import { Platform, View, Text, Pressable, TouchableOpacity, ActivityIndicator, AppState, Switch } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { AppStateStatus } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import * as Linking from 'expo-linking';
import * as ImagePicker from 'expo-image-picker';
import { useQuery } from '@tanstack/react-query';
import type { UserIdentity } from '@supabase/supabase-js';
import { uploadAvatar, updateUserProfile, getSession } from '@vacationist/api';
import { useAuthStore } from '../../src/stores/authStore';
import { useSignOut } from '../../src/features/auth/hooks/useSignOut';
import { useDeleteAccount } from '../../src/features/auth/hooks/useDeleteAccount';
import { useUpdateProfile } from '../../src/features/profile/hooks/useUpdateProfile';
import { useTravelDocuments } from '../../src/features/profile/hooks/useTravelDocuments';
import { useUpsertTravelDocument } from '../../src/features/profile/hooks/useUpsertTravelDocument';
import { useDeleteTravelDocument } from '../../src/features/profile/hooks/useDeleteTravelDocument';
import { usePendingAccessRequests, useRespondToAccessRequest, useActiveGrants, useRevokeDocumentAccess } from '../../src/features/profile/hooks/useDocumentAccessRequests';
import { EditProfileSheet } from '../../src/features/profile/components/EditProfileSheet';
import { TravelDocumentCard } from '../../src/features/profile/components/TravelDocumentCard';
import { AddTravelDocumentSheet } from '../../src/features/profile/components/AddTravelDocumentSheet';
import { EditTravelDocumentSheet } from '../../src/features/profile/components/EditTravelDocumentSheet';
import { BiometricGate } from '../../src/features/profile/components/BiometricGate';
import { DocumentAccessRequestBanner } from '../../src/features/profile/components/DocumentAccessRequestBanner';
import { ActiveGrantsBanner } from '../../src/features/profile/components/ActiveGrantsBanner';
import { MemberAvatar } from '../../src/features/trips/components/MemberAvatar';
import type { TravelDocument, UpsertTravelDocumentInput } from '@vacationist/types';
import { isGuest } from '@vacationist/types';
import { colors, useThemeColors, ThemedIcon, PersistentScrollView } from '@vacationist/ui';
import { isMutationBusy } from '../../src/utils/mutationStatus';
import { GuestUpgradeBanner } from '../../src/features/profile/components/GuestUpgradeBanner';
import { GuestUpgradeSheet } from '../../src/features/profile/components/GuestUpgradeSheet';
import { ConnectAccountSheet } from '../../src/features/profile/components/ConnectAccountSheet';
import { DisconnectAccountSheet } from '../../src/features/profile/components/DisconnectAccountSheet';
import { useLinkedIdentities } from '../../src/features/auth/hooks/useUnlinkIdentity';
import { useThemeStore } from '../../src/stores/themeStore';
import { useConsentStore } from '../../src/stores/consentStore';
import { useToastStore } from '../../src/stores/toastStore';
import { InviteFriendRow } from '../../src/features/profile/components/InviteFriendRow';
import { NotificationPermissionBanner } from '../../src/features/notifications/components/NotificationPermissionBanner';

function hexToRgba(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function openUrl(url: string) {
  if (Platform.OS === 'web') {
    window.open(url, '_blank', 'noopener,noreferrer');
  } else {
    Linking.openURL(url);
  }
}

// v1.39.11 — one row per provider in the "Sign-in Methods" section, replacing the old single
// ambiguous Connect/Disconnect toggle so a user can see exactly which account is linked (by
// email) rather than just a generic "connected" state, and manage each provider independently.
interface SignInMethodRowProps {
  providerKey: 'google' | 'apple';
  identity: UserIdentity | undefined;
  isCurrent: boolean;
  canDisconnect: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
}

function SignInMethodRow({ providerKey, identity, isCurrent, canDisconnect, onConnect, onDisconnect }: SignInMethodRowProps) {
  const { t } = useTranslation('profile');
  const tc = useThemeColors();
  const providerLabel = t(`disconnectAccount.provider.${providerKey}` as 'disconnectAccount.provider.google');
  const appleUnavailable = providerKey === 'apple' && Platform.OS !== 'ios' && !identity;
  const email = identity?.identity_data?.email as string | undefined;

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        minHeight: 48,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: tc.border,
        paddingHorizontal: 12,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
        <ThemedIcon
          name={providerKey === 'google' ? 'logo-google' : 'logo-apple'}
          size={18}
          color={identity ? colors.primary : tc.textMuted}
        />
        <View style={{ flex: 1 }}>
          <Text className="text-body text-text-primary">{providerLabel}</Text>
          <Text className="text-body-small text-text-muted" numberOfLines={1}>
            {identity
              ? (email ?? t('signInMethods.connected'))
              : appleUnavailable
                ? t('signInMethods.appleIphoneOnly')
                : t('signInMethods.notConnected')}
          </Text>
        </View>
      </View>

      {identity ? (
        isCurrent ? (
          <Text className="text-body-small text-text-muted">{t('signInMethods.current')}</Text>
        ) : canDisconnect ? (
          <TouchableOpacity onPress={onDisconnect} hitSlop={8}>
            <Text className="text-body-small text-danger font-semibold">{t('signInMethods.disconnect')}</Text>
          </TouchableOpacity>
        ) : null
      ) : (
        !appleUnavailable && (
          <TouchableOpacity onPress={onConnect} hitSlop={8}>
            <Text className="text-body-small text-primary font-semibold">{t('signInMethods.connect')}</Text>
          </TouchableOpacity>
        )
      )}
    </View>
  );
}

export default function ProfileScreen() {
  const { t } = useTranslation('profile');
  const { t: tCommon } = useTranslation("common");
  const { t: tConsent } = useTranslation('consent');
  const consentDecision = useConsentStore((s) => s.decision);
  const acceptConsent = useConsentStore((s) => s.accept);
  const declineConsent = useConsentStore((s) => s.decline);
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const addToast = useToastStore((s) => s.addToast);

  const [docsUnlocked, setDocsUnlocked] = useState(false);
  const [editProfileVisible, setEditProfileVisible] = useState(false);
  const [addDocVisible, setAddDocVisible] = useState(false);
  const [editingDoc, setEditingDoc] = useState<TravelDocument | null>(null);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [upgradeSheetVisible, setUpgradeSheetVisible] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [connectAccountVisible, setConnectAccountVisible] = useState(false);
  const [connectProviderTarget, setConnectProviderTarget] = useState<'google' | 'apple' | undefined>(undefined);
  const [disconnectAccountVisible, setDisconnectAccountVisible] = useState(false);
  const [disconnectIdentity, setDisconnectIdentity] = useState<UserIdentity | null>(null);
  const { data: linkedIdentities } = useLinkedIdentities();
  // v1.39.11 — read once here (not inside DisconnectAccountSheet) since both Sign-in Methods
  // rows need it to decide per-row state. `currentProviderLoaded` guards the brief window before
  // this resolves — until then neither row knows which identity is "current", and showing a
  // Disconnect action on both would risk disconnecting the session's own active identity.
  const { data: currentProvider, isSuccess: currentProviderLoaded } = useQuery({
    queryKey: ['current-auth-provider'],
    queryFn: async () => {
      const session = await getSession();
      return (session?.user.app_metadata?.provider as string | undefined) ?? null;
    },
  });
  const googleIdentity = linkedIdentities?.find((i) => i.provider === 'google');
  const appleIdentity = linkedIdentities?.find((i) => i.provider === 'apple');
  const canDisconnectAny = currentProviderLoaded && (linkedIdentities?.length ?? 0) > 1;

  function openConnect(provider: 'google' | 'apple') {
    setConnectProviderTarget(provider);
    setConnectAccountVisible(true);
  }

  function openDisconnect(identity: UserIdentity) {
    setDisconnectIdentity(identity);
    setDisconnectAccountVisible(true);
  }

  // Lock documents when the app moves to the background.
  const appStateRef = useRef<AppStateStatus>((AppState.currentState as AppStateStatus | null) ?? 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (
        appStateRef.current === 'active' &&
        (nextState === 'background' || nextState === 'inactive')
      ) {
        setDocsUnlocked(false);
      }
      appStateRef.current = nextState;
    });
    return () => sub.remove();
  }, []);

  // Reset the inline sign-out confirmation when the tab loses focus so it
  // doesn't persist stale UI state when the user switches tabs and comes back.
  useFocusEffect(
    useCallback(() => {
      return () => { setConfirmSignOut(false); setConfirmDeleteAccount(false); };
    }, [])
  );

  const { handleSignOut } = useSignOut();
  const { handleDeleteAccount, isDeleting } = useDeleteAccount();
  const tc = useThemeColors();
  const theme = useThemeStore((s) => s.theme);
  const isColorful = theme === 'colorful';
  const setTheme = useThemeStore((s) => s.setTheme);
  const updateProfile = useUpdateProfile();
  const { data: documents = [], isLoading: docsLoading } = useTravelDocuments(docsUnlocked);
  const upsertDoc = useUpsertTravelDocument();
  const deleteDoc = useDeleteTravelDocument();
  const { data: pendingRequests = [] } = usePendingAccessRequests();
  const respondToRequest = useRespondToAccessRequest();
  const { data: activeGrants = [] } = useActiveGrants();
  const revokeAccess = useRevokeDocumentAccess();

  if (!user) return null;

  async function handleAvatarChange() {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      addToast('warning', t('avatar.permissionBody'));
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });

    if (result.canceled || !result.assets[0]) return;

    const asset = result.assets[0];
    if (asset.fileSize && asset.fileSize > 5 * 1024 * 1024) {
      addToast('error', t('avatar.tooLargeBody'));
      return;
    }

    setAvatarUploading(true);
    try {
      const response = await fetch(asset.uri);
      const arrayBuffer = await response.arrayBuffer();
      const mimeType = asset.mimeType ?? 'image/jpeg';
      const publicUrl = await uploadAvatar(user!.id, arrayBuffer, mimeType);
      const updated = await updateUserProfile(user!.id, { avatar_url: publicUrl });
      setUser(updated);
    } catch {
      addToast('error', t('avatar.uploadFailedBody'));
    } finally {
      setAvatarUploading(false);
    }
  }

  const existingTypes = documents.map((d) => d.document_type);
  const canAddMore = existingTypes.length < 2;

  function handleUpsert(input: UpsertTravelDocumentInput) {
    upsertDoc.mutate(input, {
      onSuccess: () => {
        setAddDocVisible(false);
        setEditingDoc(null);
      },
    });
  }

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <PersistentScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, gap: 24 }}
      >
        {/* Header */}
        <View className="items-center gap-sm pt-md">
          <Pressable
            onPress={handleAvatarChange}
            disabled={avatarUploading}
            style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
          >
            <View style={{ position: 'relative' }}>
              <MemberAvatar name={user.name} avatarUrl={user.avatar_url} size="lg" />
              <View
                style={{
                  position: 'absolute',
                  bottom: 0,
                  right: 0,
                  width: 22,
                  height: 22,
                  borderRadius: 11,
                  backgroundColor: colors.primary,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {avatarUploading ? (
                  <ActivityIndicator size={10} color={isColorful ? colors.surfaceElevated : '#fff'} />
                ) : (
                  <ThemedIcon name="camera" size={12} color={isColorful ? colors.surfaceElevated : '#fff'} />
                )}
              </View>
            </View>
          </Pressable>
          <Text className="text-heading-l text-text-primary font-semibold">{user.name}</Text>
          {user.email && (
            <Text className="text-body text-text-secondary">{user.email}</Text>
          )}
          <View className="flex-row gap-xs">
            <View className="bg-surface border border-border rounded-full px-sm py-xs">
              <Text className="text-label text-text-muted">{user.locale ?? '—'}</Text>
            </View>
          </View>
        </View>

        {/* Notification permission recovery */}
        <NotificationPermissionBanner />

        {/* Guest upgrade banner */}
        {isGuest(user) && (
          <GuestUpgradeBanner onPress={() => setUpgradeSheetVisible(true)} />
        )}

        {/* Edit profile */}
        <Pressable
          onPress={() => setEditProfileVisible(true)}
          className="flex-row items-center justify-between bg-surface border border-border rounded-md px-md min-h-[48px]"
        >
          <Text className="text-body text-text-primary">{t('edit.title')}</Text>
          <ThemedIcon name="chevron-forward" size={18} color="#5C5C5C" />
        </Pressable>

        {/* Invite a friend — not trip-specific, any user (guest or real) can invite. */}
        <InviteFriendRow
          userId={user.id}
          onShared={(result) => {
            if (result === 'shared') addToast('success', t('inviteFriend.toast.shared'));
            if (result === 'copied') addToast('success', t('inviteFriend.toast.copied'));
          }}
        />

        {/* Pending access request banner */}
        {pendingRequests.length > 0 && (
          <DocumentAccessRequestBanner
            requests={pendingRequests}
            onGrant={(requestId) => respondToRequest.mutate({ requestId, granted: true })}
            onDeny={(requestId) => respondToRequest.mutate({ requestId, granted: false })}
            isPending={isMutationBusy(respondToRequest)}
          />
        )}

        {/* Active grants banner — lets the user see and revoke what they have shared */}
        <ActiveGrantsBanner
          grants={activeGrants}
          onRevoke={(requestId) => revokeAccess.mutate(requestId)}
          isRevoking={isMutationBusy(revokeAccess)}
        />

        {/* Travel documents */}
        <View className="gap-sm">
          <Text className="text-label text-text-muted uppercase">{t('section.travelDocuments')}</Text>
          <Text className="text-body-small text-text-muted">
            {t('section.travelDocsSubtitle')}
          </Text>

          <BiometricGate onUnlocked={() => setDocsUnlocked(true)} unlocked={docsUnlocked}>
            {docsLoading ? (
              <View className="py-lg items-center">
                <ActivityIndicator color={colors.primary} />
              </View>
            ) : (
              <View className="gap-sm">
                {documents.map((doc) => (
                  <TravelDocumentCard
                    key={doc.id}
                    document={doc}
                    onEdit={() => setEditingDoc(doc)}
                    onDelete={() => deleteDoc.mutate(doc.id)}
                    isDeleting={isMutationBusy(deleteDoc)}
                  />
                ))}

                {canAddMore && (
                  <Pressable
                    onPress={() => setAddDocVisible(true)}
                    className="flex-row items-center justify-center gap-sm min-h-[48px] rounded-md border border-dashed border-border"
                  >
                    <ThemedIcon name="add" size={18} color={colors.primary} />
                    <Text className="text-body text-primary font-medium">
                      {existingTypes.includes('passport') ? t('section.addIdCard') : t('section.addPassport')}
                    </Text>
                  </Pressable>
                )}

                {documents.length === 0 && (
                  <Text className="text-body-small text-text-muted text-center py-sm">
                    {t('section.noDocuments')}
                  </Text>
                )}
              </View>
            )}
          </BiometricGate>
        </View>
        {/* Theme */}
        <View>
          <Text className="text-label text-text-muted uppercase mb-sm">{t('section.appearance')}</Text>
          <View style={{ flexDirection: 'row', backgroundColor: tc.surface, borderWidth: 1, borderColor: tc.border, borderRadius: 12, padding: 4, gap: 4 }}>
            {(['light', 'system', 'dark', 'colorful'] as const).map((option) => {
              const labels = { light: t('appearance.light'), system: t('appearance.system'), dark: t('appearance.dark'), colorful: t('appearance.colorful') } as const;
              const icons = { light: 'sunny-outline', system: 'phone-portrait-outline', dark: 'moon-outline', colorful: 'color-palette-outline' } as const;
              const active = theme === option;
              const textColor = active ? (theme === 'colorful' ? colors.surface : '#fff') : tc.textSecondary;
              return (
                <TouchableOpacity
                  key={option}
                  onPress={() => setTheme(option)}
                  activeOpacity={0.8}
                  style={{
                    flex: 1,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                    paddingVertical: 8,
                    borderRadius: 8,
                    backgroundColor: active ? colors.primary : 'transparent',
                  }}
                >
                  <ThemedIcon name={icons[option]} size={14} color={textColor} />
                  <Text style={{ fontSize: 13, fontWeight: active ? '600' : '400', color: textColor }}>
                    {labels[option]}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Sign-in methods — mobile only, non-guest users only */}
        {Platform.OS !== 'web' && !isGuest(user) && (
          <View className="gap-sm">
            <Text className="text-label text-text-muted uppercase">{t('section.signInMethods')}</Text>
            <View className="gap-sm">
              <SignInMethodRow
                providerKey="google"
                identity={googleIdentity}
                isCurrent={!!googleIdentity && currentProvider === 'google'}
                canDisconnect={canDisconnectAny}
                onConnect={() => openConnect('google')}
                onDisconnect={() => googleIdentity && openDisconnect(googleIdentity)}
              />
              {/* Always rendered, even on Android with no Apple identity — SignInMethodRow's
                  own appleUnavailable check shows an "iPhone only" caption instead of a Connect
                  button in that case, rather than omitting the row (and the explanation) entirely. */}
              <SignInMethodRow
                providerKey="apple"
                identity={appleIdentity}
                isCurrent={!!appleIdentity && currentProvider === 'apple'}
                canDisconnect={canDisconnectAny}
                onConnect={() => openConnect('apple')}
                onDisconnect={() => appleIdentity && openDisconnect(appleIdentity)}
              />
            </View>
          </View>
        )}

        {/* Privacy — Android attribution opt-in & web cookie consent */}
        {(Platform.OS === 'android' || Platform.OS === 'web') && (
          <View className="gap-sm">
            <Text className="text-label text-text-muted uppercase">{tConsent('privacy.sectionTitle')}</Text>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                minHeight: 56,
                borderRadius: 12,
                borderWidth: isColorful ? 2 : 1,
                borderColor: tc.border,
                backgroundColor: tc.surface,
                paddingHorizontal: 12,
                paddingVertical: 10,
                ...(isColorful && Platform.OS === 'web' ? { boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } : {}),
              }}
            >
              <View style={{ flex: 1 }}>
                <Text className="text-body text-text-primary">
                  {Platform.OS === 'web' ? tConsent('privacy.webLabel') : tConsent('privacy.androidLabel')}
                </Text>
                <Text className="text-body-small text-text-muted">
                  {Platform.OS === 'web' ? tConsent('privacy.webDesc') : tConsent('privacy.androidDesc')}
                </Text>
              </View>
              <Switch
                value={consentDecision === 'granted'}
                onValueChange={(enabled) => {
                  if (enabled) acceptConsent();
                  else declineConsent();
                }}
                trackColor={{ false: tc.border, true: colors.primary }}
                thumbColor={colors.surface}
              />
            </View>
          </View>
        )}

        {/* Sign out */}
        {confirmSignOut ? (
          <View className="flex-row gap-sm">
            <TouchableOpacity
              onPress={() => setConfirmSignOut(false)}
              style={{ flex: 1, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: tc.border, alignItems: 'center', justifyContent: 'center' }}
            >
              <Text className="text-body text-text-secondary">{tCommon('button.cancel')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleSignOut}
              style={{ flex: 1, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: tc.danger, alignItems: 'center', justifyContent: 'center', backgroundColor: hexToRgba(tc.danger, 0.1) }}
            >
              <Text className="text-body text-danger font-semibold">{tCommon('button.confirm')}</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity
            onPress={() => { setConfirmSignOut(true); setConfirmDeleteAccount(false); }}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: tc.danger }}
          >
            <ThemedIcon name="log-out-outline" size={18} color={colors.danger} />
            <Text className="text-body text-danger font-semibold">{t('signOut')}</Text>
          </TouchableOpacity>
        )}
        {/* Delete account — only for registered (non-guest) users */}
        {!isGuest(user) && (
          confirmDeleteAccount ? (
            <View className="flex-row gap-sm">
              <TouchableOpacity
                disabled={isDeleting}
                onPress={() => setConfirmDeleteAccount(false)}
                style={{ flex: 1, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: tc.border, alignItems: 'center', justifyContent: 'center', opacity: isDeleting ? 0.5 : 1 }}
              >
                <Text className="text-body text-text-secondary">{tCommon('button.cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={isDeleting}
                onPress={async () => {
                  try {
                    await handleDeleteAccount();
                  } catch {
                    addToast('error', t('deleteAccount.failed'));
                  }
                }}
                style={{ flex: 1, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: tc.danger, alignItems: 'center', justifyContent: 'center', backgroundColor: hexToRgba(tc.danger, 0.1) }}
              >
                {isDeleting
                  ? <ActivityIndicator size="small" color={tc.danger} />
                  : <Text className="text-body text-danger font-semibold">{tCommon('button.confirm')}</Text>
                }
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              onPress={() => { setConfirmDeleteAccount(true); setConfirmSignOut(false); }}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: tc.danger }}
            >
              <ThemedIcon name="trash-outline" size={18} color={colors.danger} />
              <Text className="text-body text-danger font-semibold">{t('deleteAccount')}</Text>
            </TouchableOpacity>
          )
        )}

        {/* Legal */}
        <View className="flex-row justify-center flex-wrap gap-xs pb-xs">
          <Pressable onPress={() => openUrl('https://vacationist.app/privacy-policy.html')}>
            <Text className="text-body-small text-text-muted">{t('footer.privacy')}</Text>
          </Pressable>
          <Text className="text-body-small text-text-muted">·</Text>
          <Pressable onPress={() => openUrl('https://vacationist.app/terms-of-service.html')}>
            <Text className="text-body-small text-text-muted">{t('footer.terms')}</Text>
          </Pressable>
          <Text className="text-body-small text-text-muted">·</Text>
          <Pressable onPress={() => openUrl('https://vacationist.app/impressum.html')}>
            <Text className="text-body-small text-text-muted">{t('footer.impressum')}</Text>
          </Pressable>
        </View>
      </PersistentScrollView>

      <EditProfileSheet
        visible={editProfileVisible}
        onClose={() => setEditProfileVisible(false)}
        onSubmit={(input) => {
          setEditProfileVisible(false);
          updateProfile.mutate(input);
        }}
        isPending={isMutationBusy(updateProfile)}
        user={user}
      />

      <GuestUpgradeSheet
        visible={upgradeSheetVisible}
        onClose={() => setUpgradeSheetVisible(false)}
      />

      <ConnectAccountSheet
        visible={connectAccountVisible}
        provider={connectProviderTarget}
        onClose={() => setConnectAccountVisible(false)}
        onLinked={() => addToast('success', t('connectAccount.toast.success'))}
      />

      <DisconnectAccountSheet
        visible={disconnectAccountVisible}
        identity={disconnectIdentity}
        onClose={() => setDisconnectAccountVisible(false)}
        onDisconnected={() => addToast('success', t('disconnectAccount.toast.success'))}
      />

      <AddTravelDocumentSheet
        visible={addDocVisible}
        onClose={() => setAddDocVisible(false)}
        onSubmit={handleUpsert}
        isPending={isMutationBusy(upsertDoc)}
        existingTypes={existingTypes}
      />

      {editingDoc && (
        <EditTravelDocumentSheet
          visible={!!editingDoc}
          onClose={() => setEditingDoc(null)}
          onSubmit={handleUpsert}
          isPending={isMutationBusy(upsertDoc)}
          document={editingDoc}
        />
      )}
    </SafeAreaView>
  );
}
