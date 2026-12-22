import { View, Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { CoAuthorInfo } from '@vacationist/utils';
import { MemberAvatar } from '../features/trips/components/MemberAvatar';

interface CoAuthorBadgeProps {
  author: CoAuthorInfo;
}

export function CoAuthorBadge({ author }: CoAuthorBadgeProps) {
  const { t } = useTranslation('common');

  return (
    <View className="flex-row items-center gap-xs self-start px-sm py-[2px] rounded-full bg-surface-elevated border border-border">
      <MemberAvatar
        name={author.name}
        avatarUrl={author.avatarUrl}
        size="xs"
        colorSeed={author.id}
      />
      <Text className="text-label text-text-secondary" numberOfLines={1}>
        {author.isCurrentUser
          ? t('coAuthor.suggestedByYou')
          : t('coAuthor.suggestedBy', { name: author.firstName })}
      </Text>
    </View>
  );
}
