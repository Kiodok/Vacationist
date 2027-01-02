import { memo } from 'react';
import { View, Text, Pressable, ActivityIndicator, Platform } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { TripMessageWithSender } from '@vacationist/types';
import { colors, RichText, ThemedIcon, useResolvedTheme } from '@vacationist/ui';
import { MemberAvatar } from '../../trips/components/MemberAvatar';
import { formatMessageTimeParts } from '../utils/formatMessageTime';

export type MessageDeliveryState = 'sent' | 'pending' | 'failed' | 'retrying';

interface ChatMessageRowProps {
  message: TripMessageWithSender;
  isOwn: boolean;
  canDelete: boolean;
  deliveryState?: MessageDeliveryState;
  onLongPress: (message: TripMessageWithSender) => void;
  onRetry?: () => void;
  onDiscardFailed?: () => void;
}

export const ChatMessageRow = memo(function ChatMessageRow({
  message,
  isOwn,
  canDelete,
  deliveryState = 'sent',
  onLongPress,
  onRetry,
  onDiscardFailed,
}: Readonly<ChatMessageRowProps>) {
  const { t } = useTranslation('chat');
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';
  const isLight = theme === 'light';
  const senderName = message.sender?.name ?? t('unknownSender');
  const isFailed = deliveryState === 'failed';
  const isRetrying = deliveryState === 'retrying';
  const isPending = deliveryState === 'pending';
  const hasActions = isOwn || canDelete || isFailed;

  const bubbleBorderWidth = isFailed ? (isColorful ? 2 : 1) : isColorful || (isLight && !isOwn) ? 1 : 0;
  const bubbleBorderColor = isFailed ? colors.danger : colors.border;

  return (
    <Pressable
      onPress={isFailed && onRetry ? onRetry : undefined}
      onLongPress={hasActions && !isRetrying ? () => onLongPress(message) : undefined}
      delayLongPress={300}
      className={`w-full flex-row px-md py-xs ${isOwn ? 'justify-end' : 'justify-start'}`}
      style={({ pressed }) => ({
        opacity: isPending ? 0.72 : pressed && (hasActions || isFailed) ? 0.7 : 1,
      })}
    >
      <View className={`gap-sm max-w-[85%] ${isOwn ? 'flex-row-reverse' : 'flex-row'}`}>
        <MemberAvatar
          name={senderName}
          avatarUrl={message.sender?.avatar_url ?? null}
          size="sm"
          colorSeed={message.created_by}
        />
        <View className={`shrink gap-[2px] ${isOwn ? 'items-end' : 'items-start'}`}>
          <Text className="text-body-small font-semibold text-text-primary" numberOfLines={1}>
            {senderName}
          </Text>
          <View
            className={`rounded-md px-sm py-xs ${
              isFailed
                ? 'bg-danger/10'
                : isOwn
                  ? 'bg-primary/15'
                  : isLight
                    ? 'bg-surface'
                    : 'bg-surface-elevated'
            }`}
            style={{
              borderWidth: bubbleBorderWidth,
              borderColor: bubbleBorderColor,
              ...(isColorful && Platform.OS === 'web' ? { boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } : {}),
            }}
          >
            <RichText className="text-body text-text-primary text-left" selectable={!isFailed}>
              {message.text}
            </RichText>
            {(() => {
              const { datePart, timePart } = formatMessageTimeParts(message.created_at);
              return (
                <View className="flex-row gap-[4px] items-center self-end mt-[2px]">
                  {isPending && (
                    <ThemedIcon name="time-outline" size={11} color={colors.textMuted} />
                  )}
                  {datePart && (
                    <Text className="text-label text-text-muted">{datePart}</Text>
                  )}
                  <Text className="text-label text-text-muted">{timePart}</Text>
                </View>
              );
            })()}
          </View>

          {isFailed && (
            <View className="flex-row items-center gap-xs mt-[2px]">
              <Pressable
                onPress={onRetry}
                className="flex-row items-center gap-[4px]"
                hitSlop={6}
                style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
              >
                <ThemedIcon name="alert-circle-outline" size={13} color={colors.danger} />
                <Text className="text-label text-danger font-medium">
                  {t('status.failedTapToRetry')}
                </Text>
              </Pressable>
              {onDiscardFailed && (
                <Pressable
                  onPress={onDiscardFailed}
                  hitSlop={8}
                  className="p-[2px]"
                  accessibilityLabel={t('action.discardFailed')}
                  style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
                >
                  <ThemedIcon name="close-circle-outline" size={14} color={colors.textMuted} />
                </Pressable>
              )}
            </View>
          )}

          {isRetrying && (
            <View className="flex-row items-center gap-[4px] mt-[2px]">
              <ActivityIndicator size="small" color={colors.primary} />
              <Text className="text-label text-text-muted">{t('status.sending')}</Text>
            </View>
          )}
        </View>
      </View>
    </Pressable>
  );
});
