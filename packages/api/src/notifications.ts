import { supabase, freshChannel } from './client';
import type { Database } from './database.types';
import { getUserIdOfflineSafe, looksSessionValid, trustEmptyList } from './session';
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { Notification, NotificationPreference, UpdateNotificationPreferencesInput } from '@vacationist/types';

export async function getNotifications(limit = 50): Promise<Notification[]> {
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw error;
  return trustEmptyList(data as unknown as Notification[]);
}

export async function getTripNotifications(tripId: string, limit = 50): Promise<Notification[]> {
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('trip_id', tripId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw error;
  return trustEmptyList(data as unknown as Notification[]);
}

export async function getUnreadCount(tripId?: string): Promise<number> {
  const { data, error } = await supabase.rpc('get_unread_notification_count', {
    p_trip_id: tripId,
  });

  if (error) throw error;
  const count = (data as number) ?? 0;
  if (count === 0 && !(await looksSessionValid())) {
    throw new Error('Zero unread notification count while session validity is unverified');
  }
  return count;
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  const { error } = await supabase.rpc('mark_notification_read', {
    p_notification_id: notificationId,
  });

  if (error) throw error;
}

export async function markAllNotificationsRead(tripId?: string): Promise<void> {
  const { error } = await supabase.rpc('mark_all_notifications_read', {
    p_trip_id: tripId,
  });

  if (error) throw error;
}

export async function deleteNotification(notificationId: string): Promise<void> {
  const { error } = await supabase
    .from('notifications')
    .delete()
    .eq('id', notificationId);

  if (error) throw error;
}

export async function deleteAllNotifications(tripId?: string): Promise<void> {
  const { error } = await supabase.rpc('delete_all_notifications', {
    p_trip_id: tripId,
  });

  if (error) throw error;
}

export async function getNotificationPreferences(tripId: string): Promise<NotificationPreference> {
  const { data, error } = await supabase
    .from('notification_preferences')
    .select('*')
    .eq('trip_id', tripId)
    .single();

  if (error) throw error;
  return data as unknown as NotificationPreference;
}

export async function updateNotificationPreferences(
  tripId: string,
  prefs: UpdateNotificationPreferencesInput,
): Promise<NotificationPreference> {
  const userId = await getUserIdOfflineSafe();

  const { data, error } = await supabase
    .from('notification_preferences')
    .update(prefs as Database['public']['Tables']['notification_preferences']['Update'])
    .eq('trip_id', tripId)
    .eq('user_id', userId)
    .select()
    .single();

  if (error) throw error;
  return data as unknown as NotificationPreference;
}

export async function sendOrganizerNudge(tripId: string, title: string, body: string): Promise<void> {
  const { error } = await supabase.rpc('send_organizer_nudge', {
    p_trip_id: tripId,
    p_title: title,
    p_body: body,
  });

  if (error) throw error;
}

export interface NotificationRealtimeCallbacks {
  onInsert: (notification: Notification) => void;
  onUpdate: (notification: Notification) => void;
  onDelete: (notification: Notification) => void;
}

export function subscribeToNotificationsRealtime(
  userId: string,
  callbacks: NotificationRealtimeCallbacks,
  onStatus?: (status: string) => void,
): RealtimeChannel {
  return freshChannel(`notifications:${userId}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
      (payload) => callbacks.onInsert(payload.new as unknown as Notification),
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
      (payload) => callbacks.onUpdate(payload.new as unknown as Notification),
    )
    .on(
      'postgres_changes',
      { event: 'DELETE', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
      (payload) => callbacks.onDelete(payload.old as unknown as Notification),
    )
    .subscribe((status) => onStatus?.(status));
}

export function unsubscribeFromNotifications(channel: RealtimeChannel): void {
  supabase.removeChannel(channel);
}
