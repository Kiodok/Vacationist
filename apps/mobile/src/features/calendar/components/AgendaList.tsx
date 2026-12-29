import { SectionList, View, Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { Activity } from '@vacationist/types';
import { splitDayActivities } from '@vacationist/utils';
import { colors , ThemedIcon } from '@vacationist/ui';
import type { IoniconsName } from '@vacationist/ui';
import { AgendaItem } from './AgendaItem';
import { EmptyCalendarDay } from './EmptyCalendarDay';

interface AgendaListProps {
  activities: Activity[];
  selectedDate: string;
  onActivityPress: (activity: Activity) => void;
  attendeesByActivity?: Record<string, string[]>;
  isOrganizer?: boolean;
  currentUserId?: string;
}

interface AgendaSection {
  title: string;
  icon: IoniconsName;
  data: Activity[];
}

export function AgendaList({ activities, selectedDate, onActivityPress, attendeesByActivity, isOrganizer = false, currentUserId }: AgendaListProps) {
  const { t } = useTranslation('calendar');

  if (activities.length === 0) {
    return <EmptyCalendarDay date={selectedDate} />;
  }

  const { allDay, timed } = splitDayActivities(activities);

  const sections: AgendaSection[] = [];
  if (timed.length > 0) {
    sections.push({ title: t('scheduled'), icon: 'time-outline', data: timed });
  }
  if (allDay.length > 0) {
    sections.push({ title: t('allDay'), icon: 'sunny-outline', data: allDay });
  }

  return (
    <SectionList
      sections={sections}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => (
        <AgendaItem
          activity={item}
          onPress={onActivityPress}
          attendees={attendeesByActivity?.[item.id]}
          isOrganizer={isOrganizer}
          currentUserId={currentUserId}
        />
      )}
      renderSectionHeader={({ section }) => (
        <View className="flex-row items-center gap-sm px-md pt-md pb-sm">
          <ThemedIcon name={section.icon} size={16} color={colors.textSecondary} />
          <Text className="text-body-small text-text-secondary font-semibold">
            {section.title}
          </Text>
          <Text className="text-body-small text-text-muted">
            ({section.data.length})
          </Text>
        </View>
      )}
      contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24, gap: 8 }}
      stickySectionHeadersEnabled={false}
    />
  );
}
