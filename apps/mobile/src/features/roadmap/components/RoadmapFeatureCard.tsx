import { View, Text, Pressable, TouchableOpacity, Platform } from 'react-native';
import { Link, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ThemedIcon, useThemeColors, useResolvedTheme } from '@vacationist/ui';
import type { RoadmapFeature, RoadmapStatus, SupportedLocale } from '@vacationist/types';
import {
  getAdjacentStatus,
  getLocalizedFeatureDescription,
  getLocalizedFeatureTitle,
  normalizeTargetVersion,
} from '../utils/roadmapHelpers';

interface RoadmapFeatureCardProps {
  feature: RoadmapFeature;
  isAdmin: boolean;
  isUpvoting: boolean;
  href: Href;
  onUpvote: () => void;
  onShare: () => void;
  onMoveStatus?: (nextStatus: RoadmapStatus) => void;
  onEdit?: () => void;
  onDelete?: () => void;
}

export function RoadmapFeatureCard({
  feature,
  isAdmin,
  isUpvoting,
  href,
  onUpvote,
  onShare,
  onMoveStatus,
  onEdit,
  onDelete,
}: RoadmapFeatureCardProps) {
  const { t, i18n } = useTranslation('roadmap');
  const tc = useThemeColors();
  const isColorful = useResolvedTheme() === 'colorful';

  const currentLocale: SupportedLocale = i18n.language?.startsWith('de') ? 'de' : 'en';
  const displayTitle = getLocalizedFeatureTitle(feature, currentLocale);
  const displayDescription = getLocalizedFeatureDescription(feature, currentLocale);
  const isMissingDe = !feature.title_de?.trim() || !feature.description_de?.trim();

  const prevStatus = getAdjacentStatus(feature.status, 'prev');
  const nextStatus = getAdjacentStatus(feature.status, 'next');
  const normalizedVersion = normalizeTargetVersion(feature.target_version);
  const upvoteColor = feature.has_upvoted
    ? (isColorful ? tc.surface : '#FFFFFF')
    : tc.textPrimary;

  return (
    <View
      className="bg-surface rounded-md p-md border"
      style={{
        position: 'relative',
        borderColor: tc.border,
        borderWidth: isColorful ? 1.5 : 1,
        ...(isColorful && Platform.OS === 'web'
          ? { boxShadow: '0 1px 4px rgba(0,0,0,0.12)' }
          : {}),
      }}
    >
      <Link href={href} asChild>
        <Pressable
          accessibilityLabel={displayTitle}
          className="rounded-md"
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            zIndex: 1,
          }}
        >
          {({ pressed }) => (
            <View
              pointerEvents="none"
              className="flex-1 rounded-md"
              style={pressed ? { backgroundColor: tc.textPrimary, opacity: 0.08 } : undefined}
            />
          )}
        </Pressable>
      </Link>

      <View pointerEvents="none" className="flex-row items-start justify-between gap-xs" style={{ zIndex: 2 }}>
        <View className="flex-1 gap-xs">
          {(normalizedVersion || (isAdmin && isMissingDe)) && (
            <View className="flex-row items-center flex-wrap gap-xs">
              {normalizedVersion && (
                <View
                  className="px-sm py-[2px] rounded-full self-start"
                  style={{
                    backgroundColor: isColorful ? tc.surfaceElevated : tc.background,
                    borderColor: tc.primary,
                    borderWidth: 1,
                  }}
                >
                  <Text className="text-caption font-semibold" style={{ color: tc.primary }}>
                    {t('card.targetVersionBadge', { version: normalizedVersion })}
                  </Text>
                </View>
              )}
              {isAdmin && isMissingDe && (
                <View
                  className="px-sm py-[2px] rounded-full self-start"
                  style={{
                    backgroundColor: isColorful ? tc.surfaceElevated : tc.background,
                    borderColor: tc.warning,
                    borderWidth: 1,
                  }}
                >
                  <Text className="text-caption font-semibold" style={{ color: tc.warning }}>
                    {t('admin.missingDeBadge')}
                  </Text>
                </View>
              )}
            </View>
          )}
          <Text className="text-body font-bold text-text-primary" numberOfLines={2}>
            {displayTitle}
          </Text>
        </View>

        <View pointerEvents="auto">
          <Pressable
            onPress={onShare}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('card.share')}
            className="p-[4px] rounded-full"
            style={({ pressed }) => (pressed ? { opacity: 0.65 } : undefined)}
          >
            <ThemedIcon name="share-outline" size={16} color={tc.textSecondary} />
          </Pressable>
        </View>
      </View>

      <View pointerEvents="none" className="mt-xs" style={{ zIndex: 2 }}>
        <Text className="text-body-small text-text-secondary" numberOfLines={3}>
          {displayDescription}
        </Text>
      </View>

      <View
        pointerEvents="none"
        className="flex-row items-center justify-between mt-md gap-xs flex-wrap"
        style={{ zIndex: 2 }}
      >
        <View pointerEvents="auto">
          <TouchableOpacity
            onPress={onUpvote}
            disabled={isUpvoting}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityState={{ selected: feature.has_upvoted }}
            accessibilityLabel={
              feature.has_upvoted
                ? t('card.removeUpvoteA11y', { title: displayTitle, count: feature.upvote_count })
                : t('card.upvoteA11y', { title: displayTitle, count: feature.upvote_count })
            }
            className="flex-row items-center gap-[6px] px-sm py-[6px] rounded-full"
            style={{
              backgroundColor: feature.has_upvoted ? tc.primary : (isColorful ? tc.surfaceElevated : tc.background),
              borderColor: feature.has_upvoted ? tc.primary : tc.border,
              borderWidth: 1,
              opacity: isUpvoting ? 0.7 : 1,
            }}
          >
            <ThemedIcon
              name={feature.has_upvoted ? 'caret-up' : 'caret-up-outline'}
              size={15}
              color={upvoteColor}
            />
            <Text className="text-body-small font-semibold" style={{ color: upvoteColor }}>
              {feature.upvote_count}
            </Text>
          </TouchableOpacity>
        </View>

        {isAdmin && (
          <View pointerEvents="auto" className="flex-row items-center gap-[4px]">
            {prevStatus && onMoveStatus && (
              <Pressable
                onPress={() => onMoveStatus(prevStatus)}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={t('admin.moveLeft')}
                className="p-[6px] rounded-full"
                style={{ backgroundColor: tc.background, borderWidth: 1, borderColor: tc.border }}
              >
                <ThemedIcon name="arrow-back-outline" size={14} color={tc.textSecondary} />
              </Pressable>
            )}
            {nextStatus && onMoveStatus && (
              <Pressable
                onPress={() => onMoveStatus(nextStatus)}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={t('admin.moveRight')}
                className="p-[6px] rounded-full"
                style={{ backgroundColor: tc.background, borderWidth: 1, borderColor: tc.border }}
              >
                <ThemedIcon name="arrow-forward-outline" size={14} color={tc.textSecondary} />
              </Pressable>
            )}
            {onEdit && (
              <Pressable
                onPress={onEdit}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={t('admin.editTitle')}
                className="p-[6px] rounded-full"
                style={{ backgroundColor: tc.background, borderWidth: 1, borderColor: tc.border }}
              >
                <ThemedIcon name="pencil-outline" size={14} color={tc.primary} />
              </Pressable>
            )}
            {onDelete && (
              <Pressable
                onPress={onDelete}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={t('admin.delete')}
                className="p-[6px] rounded-full"
                style={{ backgroundColor: tc.background, borderWidth: 1, borderColor: tc.border }}
              >
                <ThemedIcon name="trash-outline" size={14} color={tc.danger} />
              </Pressable>
            )}
          </View>
        )}
      </View>
    </View>
  );
}
