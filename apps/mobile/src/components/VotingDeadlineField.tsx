import { View, Text, Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';
import { splitLocalDeadline, combineLocalDeadline, isDeadlinePassed } from '@vacationist/utils';
import { colors, ThemedIcon } from '@vacationist/ui';
import { DateTimePickerField } from './DateTimePickerField';

interface VotingDeadlineFieldProps {
  value: string | null | undefined;
  onChange: (isoUtc: string | null) => void;
  error?: string;
}

function defaultTimeForDate(dateStr: string): string {
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if (dateStr === todayStr && now.getHours() < 18) {
    return '18:00';
  }
  return '23:59';
}

export function VotingDeadlineField({
  value,
  onChange,
  error,
}: Readonly<VotingDeadlineFieldProps>) {
  const { t } = useTranslation('common');
  const { date, time } = splitLocalDeadline(value);
  const passedError = value && isDeadlinePassed(value) ? t('votingDeadline.mustBeFuture') : undefined;
  const shownError = error ?? passedError;

  return (
    <View className="gap-xs">
      <View className="flex-row items-center justify-between">
        <View className="flex-row items-center gap-xs flex-1">
          <ThemedIcon name="hourglass-outline" size={14} color={colors.textMuted} />
          <Text className="text-label text-text-muted uppercase">{t('votingDeadline.label')}</Text>
        </View>
        {value ? (
          <Pressable
            onPress={() => onChange(null)}
            hitSlop={8}
            style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
          >
            <Text className="text-label text-primary font-medium">{t('votingDeadline.clear')}</Text>
          </Pressable>
        ) : null}
      </View>

      <View className="flex-row gap-sm">
        <View className="flex-1">
          <DateTimePickerField
            mode="date"
            value={date}
            placeholder={t('votingDeadline.date')}
            minimumDate={new Date()}
            clearable
            hasError={Boolean(shownError)}
            onChange={(nextDate) => {
              if (!nextDate) {
                onChange(null);
                return;
              }
              onChange(combineLocalDeadline(nextDate, time ?? defaultTimeForDate(nextDate)));
            }}
          />
        </View>
        <View className="flex-1">
          <DateTimePickerField
            mode="time"
            value={time}
            placeholder={t('votingDeadline.time')}
            clearable
            hasError={Boolean(shownError)}
            onChange={(nextTime) => {
              if (!date) return;
              onChange(combineLocalDeadline(date, nextTime));
            }}
          />
        </View>
      </View>

      {shownError ? (
        <Text className="text-danger text-body-small">{shownError}</Text>
      ) : (
        <Text className="text-body-small text-text-muted">{t('votingDeadline.hint')}</Text>
      )}
    </View>
  );
}
