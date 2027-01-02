import { useState } from 'react';
import { View, Text } from 'react-native';
import { Image } from 'expo-image';
import { AVATAR_COLORS, COLORFUL_AVATAR_COLORS, useResolvedTheme, useThemeColors } from '@vacationist/ui';

type AvatarSize = 'xs' | 'sm' | 'md' | 'lg';

const sizeConfig: Record<AvatarSize, { sizePx: number; text: string }> = {
  xs: { sizePx: 18, text: 'text-[9px]' },
  sm: { sizePx: 32, text: 'text-[12px]' },
  md: { sizePx: 40, text: 'text-[14px]' },
  lg: { sizePx: 56, text: 'text-[18px]' },
};

function hashCode(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

function getInitials(name: string): string {
  return name
    .split(' ')
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

interface MemberAvatarProps {
  name: string;
  avatarUrl: string | null;
  size?: AvatarSize;
  colorSeed?: string;
}

export function MemberAvatar({ name, avatarUrl, size = 'md', colorSeed }: MemberAvatarProps) {
  const config = sizeConfig[size];
  const [imgError, setImgError] = useState(false);
  const theme = useResolvedTheme();
  const themeColors = useThemeColors();
  const isColorful = theme === 'colorful';

  if (avatarUrl && !imgError) {
    return (
      <Image
        source={{ uri: avatarUrl }}
        style={{ width: config.sizePx, height: config.sizePx, borderRadius: config.sizePx / 2 }}
        // Disk cache so avatars render offline; recyclingKey avoids a stale
        // image flashing when the same <Image> node is reused for a different member.
        cachePolicy="disk"
        recyclingKey={avatarUrl}
        contentFit="cover"
        onError={() => setImgError(true)}
      />
    );
  }

  const seed = colorSeed ?? name;
  const palette = isColorful ? COLORFUL_AVATAR_COLORS : AVATAR_COLORS;
  const color = palette[hashCode(seed) % palette.length];

  return (
    <View
      style={{
        width: config.sizePx,
        height: config.sizePx,
        borderRadius: config.sizePx / 2,
        backgroundColor: isColorful ? themeColors.surfaceElevated : color + '26',
        borderWidth: isColorful ? 1.5 : 0,
        borderColor: isColorful ? color : undefined,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text className={`${config.text} font-semibold`} style={{ color }}>
        {getInitials(name)}
      </Text>
    </View>
  );
}
