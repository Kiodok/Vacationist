import { useState } from 'react';
import { View, Text, Pressable, Linking, Platform } from 'react-native';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import type { LinkPreview } from '@vacationist/types';
import { colors, ThemedIcon, useResolvedTheme } from '@vacationist/ui';

interface LinkPreviewCardProps {
  preview: LinkPreview;
  compact?: boolean;
  onRemove?: () => void;
}

export function LinkPreviewCard({ preview, compact = false, onRemove }: LinkPreviewCardProps) {
  const { t } = useTranslation('common');
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';
  const [imageError, setImageError] = useState(false);

  const showImage = !!preview.image_url && preview.image_url.startsWith('https://') && !imageError;

  const handleOpen = () => {
    if (preview.url.startsWith('https://')) {
      void Linking.openURL(preview.url);
    }
  };

  return (
    <Pressable
      onPress={handleOpen}
      accessibilityRole="link"
      accessibilityLabel={preview.title ?? preview.site_name ?? t('linkPreview.open')}
      className="bg-surface-elevated border border-border rounded-sm overflow-hidden flex-row items-stretch"
      style={({ pressed }) => ({
        opacity: pressed ? 0.8 : 1,
        ...(isColorful && Platform.OS === 'web' ? { boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } : {}),
      })}
    >
      {showImage && (
        <Image
          source={{ uri: preview.image_url! }}
          style={{ width: compact ? 64 : 84, minHeight: compact ? 64 : 78 }}
          cachePolicy="disk"
          recyclingKey={preview.image_url!}
          contentFit="cover"
          onError={() => setImageError(true)}
        />
      )}

      <View className="flex-1 px-sm py-xs justify-center gap-[2px]">
        <View className="flex-row items-center gap-xs">
          <ThemedIcon name="link-outline" size={12} color={colors.textMuted} />
          <Text className="text-label text-text-muted flex-1" numberOfLines={1}>
            {preview.site_name ?? preview.url.replace(/^https:\/\//, '')}
          </Text>
          {onRemove ? (
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                onRemove();
              }}
              hitSlop={8}
              accessibilityLabel={t('linkPreview.remove')}
              className="p-[2px]"
            >
              <ThemedIcon name="close-circle" size={16} color={colors.textMuted} />
            </Pressable>
          ) : (
            <ThemedIcon name="open-outline" size={12} color={colors.primary} />
          )}
        </View>

        {preview.title ? (
          <Text className="text-body-small font-semibold text-text-primary" numberOfLines={compact ? 1 : 2}>
            {preview.title}
          </Text>
        ) : null}

        {!compact && preview.description ? (
          <Text className="text-label text-text-secondary" numberOfLines={2}>
            {preview.description}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}
