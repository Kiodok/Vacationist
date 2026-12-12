import { Pressable, Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ThemedIcon, colors } from '@vacationist/ui';
import { shareText } from '../../../utils/share';

interface Props {
  userId: string;
  onShared: (result: 'shared' | 'copied') => void;
}

// Growth Loop batch (v1.41.0), Item 2.5 — generic "invite someone to the app" action, distinct
// from a trip invite: no trip is involved, the link just lands a new installer on the right
// store via docs/get-app.html. utm_content carries the inviting user's id so a resulting
// sign-up can be attributed back to them (see get-app.html's Play Store `referrer=` rewrite +
// the existing installReferrer.ts / attribution-capi pipeline, already used for Reddit ads).
export function InviteFriendRow({ userId, onShared }: Props) {
  const { t } = useTranslation('profile');

  async function handlePress() {
    const link = `https://vacationist.app/get-app?utm_source=app&utm_medium=referral&utm_campaign=invite_friend&utm_content=${userId}`;
    const message = t('inviteFriend.shareMessage', { link });
    const result = await shareText({ text: message, title: t('inviteFriend.shareTitle') });
    if (result === 'shared' || result === 'copied') onShared(result);
  }

  return (
    <Pressable
      onPress={handlePress}
      className="flex-row items-center justify-between bg-surface border border-border rounded-md px-md min-h-[48px]"
    >
      <Text className="text-body text-text-primary">{t('inviteFriend.rowLabel')}</Text>
      <ThemedIcon name="share-social-outline" size={18} color={colors.primary} />
    </Pressable>
  );
}
