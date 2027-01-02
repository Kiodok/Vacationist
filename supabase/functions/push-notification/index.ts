import { createClient } from 'jsr:@supabase/supabase-js@2';
import webPush from 'npm:web-push@3.6.7';
import { constantTimeEqual } from '../_shared/constantTimeEqual.ts';
import { getServiceRoleKey, getSupabaseUrl, readBoundedText } from '../_shared/env.ts';

function isAllowedWebPushEndpoint(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port !== '') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'fcm.googleapis.com' ||
      host === 'android.googleapis.com' ||
      host === 'updates.push.services.mozilla.com' ||
      host === 'web.push.apple.com' ||
      host.endsWith('.push.apple.com') ||
      host.endsWith('.push.services.mozilla.com') ||
      host.endsWith('.notify.windows.com') ||
      host.endsWith('.push.samsungosp.com')
    );
  } catch {
    return false;
  }
}

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

// ── i18n translation map for push notification types ─────────────────────────
// Maps notification_type → locale → { title, body }
// Body templates support {{entity}}, {{trip}}, {{creator}} placeholders.
type NotifTranslation = { title: string; body: string };
type LocaleTranslations = Record<string, NotifTranslation>;
const NOTIFICATION_TRANSLATIONS: Record<string, LocaleTranslations> = {
  new_activity: {
    en: { title: 'New activity added', body: '{{creator}} added "{{entity}}" to "{{trip}}".' },
    de: { title: 'Neue Aktivität', body: '{{creator}} hat "{{entity}}" zu "{{trip}}" hinzugefügt.' },
  },
  vote_finalized: {
    en: { title: 'Voting finalized', body: 'Voting is closed for "{{entity}}" in "{{trip}}".' },
    de: { title: 'Abstimmung abgeschlossen', body: 'Die Abstimmung zu "{{entity}}" in "{{trip}}" ist abgeschlossen.' },
  },
  vote_update: {
    en: { title: 'Vote result', body: 'The group has voted on "{{entity}}".' },
    de: { title: 'Abstimmungsergebnis', body: 'Die Gruppe hat über "{{entity}}" abgestimmt.' },
  },
  expense_change: {
    en: { title: 'New expense added', body: '{{creator}} added "{{entity}}" to "{{trip}}".' },
    de: { title: 'Neue Ausgabe', body: '{{creator}} hat "{{entity}}" zu "{{trip}}" hinzugefügt.' },
  },
  new_member: {
    en: { title: 'New member joined', body: '{{creator}} is now part of "{{trip}}".' },
    de: { title: 'Neues Mitglied', body: '{{creator}} ist jetzt Teil von "{{trip}}".' },
  },
  schedule_change: {
    en: { title: 'Schedule updated', body: '"{{entity}}" in "{{trip}}" has been rescheduled.' },
    de: { title: 'Zeitplan geändert', body: '"{{entity}}" in "{{trip}}" wurde neu geplant.' },
  },
  // 'reminder' covers trip-start reminders (context_trip set) and organizer nudges (no context).
  // The translateNotification function uses context_trip presence to distinguish them.
  reminder: {
    en: { title: 'Trip reminder', body: 'Your trip "{{trip}}" starts soon. Time to get ready!' },
    de: { title: 'Reiseerinnerung', body: 'Deine Reise "{{trip}}" beginnt bald. Zeit, sich fertig zu machen!' },
  },
  // Virtual type: activity reminders use DB type='reminder' with related_type='activity_reminder'.
  activity_reminder: {
    en: { title: 'Activity starting soon', body: '"{{entity}}" in "{{trip}}" starts in 1 hour!' },
    de: { title: 'Aktivität beginnt bald', body: '"{{entity}}" in "{{trip}}" beginnt in 1 Stunde!' },
  },
  // Virtual type: post-trip expense reminders use DB type='reminder' but body contains
  // 'unsettled expenses'. Detected below in the effectiveType chain.
  expense_reminder: {
    en: { title: 'Unsettled expenses', body: '"{{trip}}" has unsettled expenses. Open the Expenses tab to settle up.' },
    de: { title: 'Offene Ausgaben', body: '"{{trip}}" hat noch offene Ausgaben. Öffne den Ausgaben-Tab, um abzurechnen.' },
  },
  lost_found: {
    en: { title: 'Lost or Found', body: '{{creator}} reported "{{entity}}" in "{{trip}}".' },
    de: { title: 'Fundbüro', body: '{{creator}} hat "{{entity}}" in "{{trip}}" gemeldet.' },
  },
  // Virtual types: personal notifications to the tagged member use specific titles.
  // Detected below via fallbackTitle matching (same pattern as shared_packing_self).
  lost_found_found: {
    en: { title: 'Item found', body: '{{creator}} thinks you may have: "{{entity}}".' },
    de: { title: 'Gegenstand gefunden', body: '{{creator}} denkt, du könntest "{{entity}}" haben.' },
  },
  lost_found_lost: {
    en: { title: 'Item lost', body: '{{creator}} thinks you may have: "{{entity}}".' },
    de: { title: 'Gegenstand verloren', body: '{{creator}} denkt, du könntest "{{entity}}" haben.' },
  },
  lost_found_resolved: {
    en: { title: 'Case resolved', body: '"{{entity}}" has been marked as resolved in "{{trip}}".' },
    de: { title: 'Fall gelöst', body: '"{{entity}}" wurde in "{{trip}}" als gelöst markiert.' },
  },
  lost_found_reopened: {
    en: { title: 'Case reopened', body: '"{{entity}}" has been reopened in "{{trip}}".' },
    de: { title: 'Fall wieder geöffnet', body: '"{{entity}}" wurde in "{{trip}}" wieder geöffnet.' },
  },
  activity_note: {
    en: { title: 'Note added', body: '{{creator}} added a note to "{{entity}}" in "{{trip}}".' },
    de: { title: 'Notiz hinzugefügt', body: '{{creator}} hat eine Notiz zu "{{entity}}" in "{{trip}}" hinzugefügt.' },
  },
  expense_settlement: {
    en: { title: 'Expenses settled', body: '{{creator}} settled all expenses in "{{trip}}".' },
    de: { title: 'Ausgaben beglichen', body: '{{creator}} hat alle Ausgaben in "{{trip}}" beglichen.' },
  },
  trip_deleted: {
    en: { title: 'Trip deleted', body: '{{creator}} deleted "{{trip}}".' },
    de: { title: 'Reise gelöscht', body: '{{creator}} hat "{{trip}}" gelöscht.' },
  },
  member_left: {
    en: { title: '{{creator}} left', body: '{{creator}} left "{{trip}}".' },
    de: { title: '{{creator}} hat die Reise verlassen', body: '{{creator}} hat "{{trip}}" verlassen.' },
  },
  // Virtual key: same DB type member_left, context_entity='removed' means organizer kick.
  member_left_removed: {
    en: { title: '{{creator}} was removed', body: '{{creator}} was removed from "{{trip}}".' },
    de: { title: '{{creator}} wurde entfernt', body: '{{creator}} wurde aus "{{trip}}" entfernt.' },
  },
  planning_nudge: {
    en: { title: 'Ready for your next trip?', body: '"{{trip}}" was great! Start planning your next adventure.' },
    de: { title: 'Bereit für die nächste Reise?', body: '"{{trip}}" war toll! Plane dein nächstes Abenteuer.' },
  },
  review_nudge: {
    en: { title: 'Enjoying Vacationist?', body: 'Your trip is over — we\'d love a quick rating! 🌟' },
    de: { title: 'Gefällt dir Vacationist?', body: 'Deine Reise ist vorbei — wir freuen uns über eine Bewertung! 🌟' },
  },
  guest_nudge: {
    en: { title: 'Plan your own trip!', body: 'You helped plan "{{trip}}". Create your own trip — it\'s free!' },
    de: { title: 'Plane deine eigene Reise!', body: 'Du warst bei "{{trip}}" dabei. Starte deine eigene Reise — kostenlos!' },
  },
  // Guest Conversion batch (v1.40.0), Item 4 — same cron as guest_nudge above, but for a
  // still-guest recipient ("Create your own trip" isn't actionable for them without
  // upgrading first). See 20261202120000_guest_nudge_upgrade_copy_for_guests.sql.
  guest_upgrade_nudge: {
    en: { title: 'Keep your trip access', body: 'Create a free account to keep access to "{{trip}}" and everything you added.' },
    de: { title: 'Behalte deinen Reisezugriff', body: 'Erstelle ein kostenloses Konto, um Zugriff auf "{{trip}}" und alles, was du hinzugefügt hast, zu behalten.' },
  },
  trip_invite: {
    en: { title: 'Added to a trip', body: '{{creator}} added you to "{{trip}}".' },
    de: { title: 'Zu einer Reise hinzugefügt', body: '{{creator}} hat dich zu "{{trip}}" hinzugefügt.' },
  },
  sleeper_nudge: {
    en: { title: 'Ready to plan your own trip?', body: "Create one in seconds. It's free." },
    de: { title: 'Bereit für deine eigene Reise?', body: 'Erstelle sie in wenigen Sekunden, ganz kostenlos.' },
  },
  shared_packing: {
    en: { title: 'Shared Packing Update', body: '{{creator}} added "{{entity}}" for everyone in "{{trip}}".' },
    de: { title: 'Geteilte Packliste', body: '{{creator}} hat "{{entity}}" für alle in "{{trip}}" hinzugefügt.' },
  },
  // Virtual key for i_got_it notifications — they reuse DB type='shared_packing' but
  // their body starts with 'For "', which we detect below to pick the right template.
  // Keep in sync with BODY_TEMPLATES in apps/mobile/src/features/notifications/components/NotificationItem.tsx.
  shared_packing_self: {
    en: { title: 'Shared Packing Update', body: '{{creator}} is bringing "{{entity}}" for "{{trip}}".' },
    de: { title: 'Geteilte Packliste', body: '{{creator}} bringt "{{entity}}" für "{{trip}}".' },
  },
  // Virtual key for claimed who_has items — title contains ' claimed: '.
  // Keep in sync with BODY_TEMPLATES in apps/mobile/.../NotificationItem.tsx.
  shared_packing_claimed: {
    en: { title: 'Shared Packing Update', body: '{{creator}} claimed "{{entity}}" for "{{trip}}".' },
    de: { title: 'Geteilte Packliste', body: '{{creator}} hat "{{entity}}" für "{{trip}}" beansprucht.' },
  },
  // {{entity}} here is filled from resolveChatPreview() (decrypted on demand, never
  // persisted) — NOT from context_entity, which is always null for this type. This is
  // the one entry that deliberately diverges from BODY_TEMPLATES in
  // apps/mobile/src/features/notifications/components/NotificationItem.tsx, which
  // always renders the generic body below since it only has the stored (null) value.
  new_chat_message: {
    en: { title: 'New chat message in {{trip}}', body: '{{creator}}: {{entity}}' },
    de: { title: 'Neue Chat-Nachricht in {{trip}}', body: '{{creator}}: {{entity}}' },
  },
  document_access_granted: {
    en: { title: 'Document access granted', body: '{{creator}} granted you access to their travel documents in "{{trip}}".' },
    de: { title: 'Dokumentenzugriff gewährt', body: '{{creator}} hat dir Zugriff auf die Reisedokumente in "{{trip}}" gewährt.' },
  },
  // Virtual key: used when the message preview could not be decrypted at send time
  // (message was deleted/removed before delivery, or the preview RPC failed). Chat
  // content is never persisted in context_entity — see resolveChatPreview() below —
  // so this is also the template used whenever a preview genuinely isn't available.
  new_chat_message_generic: {
    en: { title: 'New chat message in {{trip}}', body: '{{creator}} sent a message.' },
    de: { title: 'Neue Chat-Nachricht in {{trip}}', body: '{{creator}} hat eine Nachricht gesendet.' },
  },
  doc_expiry_trip_expired: {
    en: { title: '{{entity}} expired before trip', body: 'Your {{entity}} expires before "{{trip}}" ({{creator}}). Renew it in time.' },
    de: { title: '{{entity}} vor Reise abgelaufen', body: 'Dein {{entity}} läuft vor „{{trip}}“ ab ({{creator}}). Kümmere dich rechtzeitig um Ersatz.' },
  },
  doc_expiry_trip_during: {
    en: { title: '{{entity}} expires during trip', body: 'Your {{entity}} expires during "{{trip}}" ({{creator}}).' },
    de: { title: '{{entity}} läuft während der Reise ab', body: 'Dein {{entity}} läuft während „{{trip}}“ ab ({{creator}}).' },
  },
  doc_expiry_trip_window: {
    en: { title: '{{entity}} validity check', body: 'Your {{entity}} ({{creator}}) may fall below common validity rules for "{{trip}}".' },
    de: { title: 'Gültigkeit prüfen: {{entity}}', body: 'Dein {{entity}} ({{creator}}) unterschreitet für „{{trip}}“ möglicherweise die übliche Restgültigkeit.' },
  },
  doc_expiry_standalone_expired: {
    en: { title: '{{entity}} expired', body: 'Your saved {{entity}} expired on {{creator}}. Update it before your next trip.' },
    de: { title: '{{entity}} abgelaufen', body: 'Dein hinterlegter {{entity}} ist am {{creator}} abgelaufen. Aktualisiere ihn vor deiner nächsten Reise.' },
  },
  doc_expiry_standalone_soon: {
    en: { title: '{{entity}} expiring soon', body: 'Your saved {{entity}} expires on {{creator}}. Check if you need to renew it soon.' },
    de: { title: '{{entity}} läuft bald ab', body: 'Dein hinterlegter {{entity}} läuft am {{creator}} ab. Prüfe rechtzeitig, ob du ihn erneuern musst.' },
  },
  voting_deadline_reminder: {
    en: { title: 'Voting closes in 3 hours', body: 'Voting for "{{entity}}" in "{{trip}}" closes in 3 hours. Cast your vote!' },
    de: { title: 'Abstimmung endet in 3 Stunden', body: 'Die Abstimmung für "{{entity}}" in "{{trip}}" schließt in 3 Stunden. Stimme jetzt ab!' },
  },
};

function localizeEntity(entity: string | null | undefined, lang: string, effectiveType: string): string | null | undefined {
  if (!entity) return entity;
  if (entity === 'Mystery Surprise' && lang === 'de') {
    return 'Geheime Überraschung';
  }
  if (effectiveType.startsWith('doc_expiry_')) {
    if (entity === 'passport') return lang === 'de' ? 'Reisepass' : 'Passport';
    if (entity === 'id_card') return lang === 'de' ? 'Personalausweis' : 'ID card';
  }
  return entity;
}

interface NotifContext {
  entity?: string | null;
  trip?: string | null;
  creator?: string | null;
}

function interpolate(template: string, ctx: NotifContext): string {
  return template
    .replaceAll('{{entity}}', ctx.entity ?? '')
    .replaceAll('{{trip}}', ctx.trip ?? '')
    .replaceAll('{{creator}}', ctx.creator ?? '');
}

function translateNotification(
  type: string,
  locale: string,
  fallbackTitle: string,
  dbBody: string | null,
  context?: NotifContext,
  relatedType?: string | null,
): { title: string; body: string } {
  const lang = locale?.split('-')[0] ?? 'en';

  // i_got_it shared packing notifications reuse DB type='shared_packing' but their body
  // starts with 'For "' — route them to the dedicated template so we don't incorrectly
  // say the item was added "for everyone".
  // lost_found notifications all share one DB type; the DB triggers distinguish the
  // personal ('Item found'/'Item lost') and lifecycle ('Case resolved'/'Case reopened')
  // variants via the stored English title. Keep in sync with resolveEffectiveType in
  // apps/mobile/src/features/notifications/components/NotificationItem.tsx.
  const effectiveType =
    type === 'shared_packing' && fallbackTitle?.includes(' claimed: ') ? 'shared_packing_claimed' :
    type === 'shared_packing' && dbBody?.startsWith('For "') ? 'shared_packing_self' :
    type === 'lost_found' && fallbackTitle === 'Item found' ? 'lost_found_found' :
    type === 'lost_found' && fallbackTitle === 'Item lost' ? 'lost_found_lost' :
    type === 'lost_found' && fallbackTitle === 'Case resolved' ? 'lost_found_resolved' :
    type === 'lost_found' && fallbackTitle === 'Case reopened' ? 'lost_found_reopened' :
    type === 'reminder' && relatedType === 'activity_reminder' ? 'activity_reminder' :
    type === 'reminder' && relatedType === 'expense_reminder' ? 'expense_reminder' :
    type === 'reminder' && relatedType === 'planning_nudge' ? 'planning_nudge' :
    type === 'reminder' && relatedType === 'guest_nudge' ? 'guest_nudge' :
    type === 'reminder' && relatedType === 'guest_upgrade_nudge' ? 'guest_upgrade_nudge' :
    type === 'reminder' && relatedType === 'review_nudge' ? 'review_nudge' :
    type === 'reminder' && relatedType === 'sleeper_nudge' ? 'sleeper_nudge' :
    type === 'reminder' && relatedType === 'doc_expiry_trip_expired' ? 'doc_expiry_trip_expired' :
    type === 'reminder' && relatedType === 'doc_expiry_trip_during' ? 'doc_expiry_trip_during' :
    type === 'reminder' && relatedType === 'doc_expiry_trip_window' ? 'doc_expiry_trip_window' :
    type === 'reminder' && relatedType === 'doc_expiry_standalone_expired' ? 'doc_expiry_standalone_expired' :
    type === 'reminder' && relatedType === 'doc_expiry_standalone_soon' ? 'doc_expiry_standalone_soon' :
    type === 'reminder' && (
      relatedType === 'voting_deadline_activity' ||
      relatedType === 'voting_deadline_accommodation' ||
      relatedType === 'voting_deadline_flight'
    ) ? 'voting_deadline_reminder' :
    type === 'member_left' && context?.entity === 'removed' ? 'member_left_removed' :
    // Chat content is never stored in context_entity (see resolveChatPreview()) — it is
    // resolved on demand right before this function is called. If that resolution came
    // back empty (message deleted before delivery, or decryption failed), fall back to
    // the entity-free generic template instead of rendering a dangling "Alice: ".
    type === 'new_chat_message' && !context?.entity ? 'new_chat_message_generic' :
    type;

  const map = NOTIFICATION_TRANSLATIONS[effectiveType];
  const translated = map ? (map[lang] ?? map['en']) : null;

  const localizedContext: NotifContext | undefined = context
    ? { ...context, entity: localizeEntity(context.entity, lang, effectiveType) }
    : context;
  const hasContext = localizedContext && (localizedContext.entity != null || localizedContext.trip != null || localizedContext.creator != null);

  // For nudges (type='reminder', no context_trip): use the DB title/body — it is already
  // translated by the organizer's client before being stored. For trip reminders
  // (type='reminder', context_trip is set), document expiry reminders, and all other types:
  // use the translated template.
  const isNudge =
    type === 'reminder' &&
    !localizedContext?.trip &&
    !relatedType?.startsWith('doc_expiry_') &&
    relatedType !== 'sleeper_nudge';
  const rawTitle = isNudge ? fallbackTitle : (translated?.title ?? fallbackTitle);
  const title = hasContext && !isNudge ? interpolate(rawTitle, localizedContext!) : rawTitle;

  let body: string;
  // Guard: if the template uses {{trip}} but context_trip is null (e.g. a "claimed"
  // shared-packing notification), rendering would produce an empty trip name.
  const templateNeedsTrip = translated?.body?.includes('{{trip}}') ?? false;
  if (templateNeedsTrip && !localizedContext?.trip) {
    body = dbBody ?? '';
  } else if (hasContext && translated?.body && !isNudge) {
    body = interpolate(translated.body, localizedContext!);
  } else {
    body = dbBody ?? translated?.body ?? '';
  }

  return { title, body };
}
// ─────────────────────────────────────────────────────────────────────────────

// Single client reused across all invocations — created once on cold start.
const supabase = createClient(
  getSupabaseUrl(),
  getServiceRoleKey(),
  { auth: { persistSession: false } },
);

// v1.34.0 item 1 — Phase 12: Web Push Notifications. Runs alongside the existing Expo push
// pipeline, not instead of it — every notification INSERT still fires this same function once;
// it now delivers to both channels for whichever tokens/subscriptions the recipient(s) have.
const VAPID_PUBLIC_KEY = Deno.env.get('VAPID_PUBLIC_KEY') ?? '';
const VAPID_PRIVATE_KEY = Deno.env.get('VAPID_PRIVATE_KEY') ?? '';
const VAPID_SUBJECT = Deno.env.get('VAPID_SUBJECT') ?? '';
// setVapidDetails validates format (subject must start with mailto:/https:, key sizes) and throws
// synchronously — since this runs at module scope, an unguarded throw here would crash the WHOLE
// function on cold start, taking the pre-existing Expo push pipeline down with it over a
// misconfigured/rotated web-push secret. Caught so a bad VAPID config only disables web push.
let webPushConfigured = !!(VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && VAPID_SUBJECT);
if (webPushConfigured) {
  try {
    webPush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  } catch (err) {
    console.error('Invalid VAPID configuration — web push disabled for this invocation:', err);
    webPushConfigured = false;
  }
}

type WebPushSubRow = { user_id: string; endpoint: string; p256dh_key: string; auth_key: string };

// `buildPayload` is per-user (not a single shared payload) so a batch push can embed the right
// notificationId per recipient — using a shared/null id would break web push's read-tracking on
// tap for batch notifications, same reasoning as the per-recipient Expo messages below.
async function sendWebPushToUsers(userIds: string[], buildPayload: (userId: string) => Record<string, unknown>): Promise<void> {
  if (!webPushConfigured || userIds.length === 0) return;

  const { data: subs } = await supabase
    .from('web_push_subscriptions')
    .select('user_id, endpoint, p256dh_key, auth_key')
    .in('user_id', userIds);

  if (!subs || subs.length === 0) return;

  const staleEndpoints: string[] = [];

  await Promise.allSettled(
    (subs as WebPushSubRow[]).map(async (row) => {
      if (!isAllowedWebPushEndpoint(row.endpoint)) {
        console.warn('[push] dropping disallowed web push endpoint host');
        staleEndpoints.push(row.endpoint);
        return;
      }
      try {
        await webPush.sendNotification(
          { endpoint: row.endpoint, keys: { p256dh: row.p256dh_key, auth: row.auth_key } },
          JSON.stringify(buildPayload(row.user_id)),
          { timeout: 10_000 },
        );
      } catch (err) {
        const statusCode = (err as { statusCode?: number } | null)?.statusCode;
        if (statusCode === 410 || statusCode === 404) {
          // Gone/Not Found — the browser revoked or lost this subscription. One bad
          // subscription must not block delivery to the rest of the recipients.
          staleEndpoints.push(row.endpoint);
        } else {
          console.error('[push] web push send failed:', err);
        }
      }
    }),
  );

  if (staleEndpoints.length > 0) {
    await supabase.from('web_push_subscriptions').delete().in('endpoint', staleEndpoints);
  }
}

// Chat message content is never persisted in notifications.context_entity (see
// 20260727100000_chat_notification_no_plaintext.sql) — trip_messages.text stays
// encrypted at rest at all times. Instead, right before a new_chat_message push is
// sent, this decrypts a short preview on demand via get_chat_push_preview(), a
// SECURITY DEFINER RPC granted to service_role only. This client authenticates with
// the service_role key, so it is the only caller allowed to invoke that RPC.
// Returns null when the type isn't chat, there's no related message id, the message
// was deleted before delivery, or decryption failed — callers must fall back to the
// entity-free "new_chat_message_generic" template in that case.
async function resolveChatPreview(type: string, relatedId: string | null): Promise<string | null> {
  if (type !== 'new_chat_message' || !relatedId) return null;

  const { data, error } = await supabase.rpc('get_chat_push_preview', {
    p_message_id: relatedId,
  });

  if (error) {
    console.error('[push] get_chat_push_preview failed:', error.message);
    return null;
  }

  return (data as string | null) ?? null;
}

interface SingleNotificationPayload {
  batch?: false;
  notification_id: string;
  trip_id: string | null;
  user_id: string;
  type: string;
  title: string;
  body: string | null;
  related_type: string | null;
  related_id: string | null;
  context_entity?: string | null;
  context_trip?: string | null;
  context_creator?: string | null;
}

interface BatchNotificationPayload {
  batch: true;
  trip_id: string;
  type: string;
  title: string;
  body: string | null;
  related_type: string | null;
  related_id: string | null;
  notification_ids: string[];
  user_ids: string[];
  context_entity?: string | null;
  context_trip?: string | null;
  context_creator?: string | null;
}

type NotificationPayload = SingleNotificationPayload | BatchNotificationPayload;

type TokenRow = { user_id: string; push_token: string };
type PrefRow = { user_id: string } & Record<string, unknown>;

interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: string;
  channelId?: string;
}

interface ExpoPushTicket {
  status: 'ok' | 'error';
  id?: string;
  message?: string;
  details?: { error?: string };
}

// Returns null for always-on notification types (no preference gate).
function preferenceColumn(type: string, relatedType?: string | null): string | null {
  switch (type) {
    case 'new_activity':    return 'new_activity';
    case 'vote_finalized':
    case 'vote_update':     return 'vote_update';
    case 'expense_change':
    case 'expense_settlement': return 'expense_change';
    case 'new_member':      return 'new_member';
    case 'schedule_change': return 'schedule_change';
    case 'reminder':        return relatedType === 'activity_reminder' ? 'activity_reminder' : 'reminder';
    case 'lost_found':      return null;
    case 'activity_note':   return 'new_activity';
    case 'shared_packing':  return 'shared_packing';
    case 'trip_deleted':     return null;
    case 'member_left':      return 'new_member';
    case 'new_chat_message': return 'new_chat_message';
    case 'document_access_granted': return null;
    // Growth Loop batch (v1.41.0) — a direct trip add; always-on, same reasoning as
    // document_access_request (the recipient has no notification_preferences row yet for
    // this trip at the moment this fires, since they've just become a member).
    case 'trip_invite':      return null;
    default:                 return null;
  }
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

// Every handled notification MUST be marked, including preference-off / no-token /
// stale-token outcomes — pg_cron retries any row left with push_sent_at IS NULL
// every 5 minutes (see 20260611180000_fix_push_invocation_flood.sql).
async function markPushSent(notificationIds: string[]): Promise<void> {
  if (notificationIds.length === 0) return;
  await supabase
    .from('notifications')
    .update({ push_sent_at: new Date().toISOString() })
    .in('id', notificationIds);
}

// Expo's push API is designed around requests of at most 100 messages. Sending
// a single oversized array (e.g. a trip with a few hundred devices registered)
// risks partial/silent failure or request-size issues outside Expo's documented
// sizing. sendToExpo() chunks internally and accumulates results, so every
// caller (handleSingle, handleBatch) gets one {sent, staleTokens} pair for the
// full input regardless of size — no call-site changes needed.
const EXPO_PUSH_CHUNK_SIZE = 100;

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

// One HTTP request to Expo for a single chunk. `tickets[idx]` corresponds to
// `tokens[idx]` — Expo returns tickets in request order — so `tokens` must be
// the exact same slice (same bounds) as the `messages` it was built from.
async function sendChunkToExpo(
  messages: ExpoPushMessage[],
  tokens: string[],
): Promise<{ sent: number; staleTokens: string[]; failed: boolean }> {
  let expoResponse: Response;
  try {
    expoResponse = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Accept-Encoding': 'gzip, deflate',
      },
      body: JSON.stringify(messages),
    });
  } catch (err) {
    console.error('[push] expo fetch threw:', err);
    return { sent: 0, staleTokens: [], failed: true };
  }

  if (!expoResponse.ok) {
    console.error('[push] expo http error:', expoResponse.status, await expoResponse.text());
    const transient = expoResponse.status === 429 || expoResponse.status >= 500;
    return { sent: 0, staleTokens: [], failed: transient };
  }

  const parsed = (await expoResponse.json().catch(() => null)) as { data?: unknown } | null;
  if (!parsed || !Array.isArray(parsed.data)) {
    console.error('[push] expo returned unexpected payload shape');
    return { sent: 0, staleTokens: [], failed: true };
  }
  const tickets = parsed.data as ExpoPushTicket[];

  const staleTokens: string[] = [];
  tickets.forEach((ticket, idx) => {
    if (ticket?.status === 'error' && ticket.details?.error === 'DeviceNotRegistered' && tokens[idx]) {
      staleTokens.push(tokens[idx]);
    }
  });

  return { sent: tickets.filter((t) => t?.status === 'ok').length, staleTokens, failed: false };
}

async function sendToExpo(
  messages: ExpoPushMessage[],
  tokens: string[],
): Promise<{ sent: number; staleTokens: string[]; failed: boolean }> {
  const messageChunks = chunk(messages, EXPO_PUSH_CHUNK_SIZE);
  const tokenChunks = chunk(tokens, EXPO_PUSH_CHUNK_SIZE);

  let sent = 0;
  let failed = false;
  const staleTokens: string[] = [];

  for (let i = 0; i < messageChunks.length; i++) {
    const result = await sendChunkToExpo(messageChunks[i], tokenChunks[i]);
    sent += result.sent;
    if (result.failed) failed = true;
    staleTokens.push(...result.staleTokens);
  }

  return { sent, staleTokens, failed };
}

async function handleSingle(payload: SingleNotificationPayload): Promise<Response> {
  // Idempotency guard: skip duplicate deliveries if already marked sent.
  const { data: notifRow } = await supabase
    .from('notifications')
    .select('push_sent_at')
    .eq('id', payload.notification_id)
    .maybeSingle();
  if (notifRow?.push_sent_at) {
    return jsonResponse({ sent: 0, reason: 'already_sent' });
  }

  const prefCol = preferenceColumn(payload.type, payload.related_type);
  if (prefCol !== null && payload.trip_id !== null) {
    const { data: prefs } = await supabase
      .from('notification_preferences')
      .select(prefCol)
      .eq('user_id', payload.user_id)
      .eq('trip_id', payload.trip_id)
      .single();

    if (prefs && prefs[prefCol] === false) {
      await markPushSent([payload.notification_id]);
      return jsonResponse({ sent: 0, reason: 'preference_off' });
    }
  }

  // Fetch the recipient's locale for translation
  const { data: userRow } = await supabase
    .from('users')
    .select('locale')
    .eq('id', payload.user_id)
    .single();
  const locale = (userRow as { locale?: string } | null)?.locale ?? 'en';

  // Chat previews are decrypted on demand right before sending — never read from
  // payload.context_entity, which is always null for new_chat_message (see
  // resolveChatPreview() above). For every other type this is a no-op (returns null
  // immediately) and payload.context_entity is used as-is.
  const chatPreview = await resolveChatPreview(payload.type, payload.related_id);
  const { title, body: translatedBody } = translateNotification(
    payload.type,
    locale,
    payload.title,
    payload.body,
    {
      entity: payload.type === 'new_chat_message' ? chatPreview : payload.context_entity,
      trip: payload.context_trip,
      creator: payload.context_creator,
    },
    payload.related_type,
  );

  const { data: tokens } = await supabase
    .from('user_push_tokens')
    .select('push_token')
    .eq('user_id', payload.user_id);

  // Deliberately no early "no_tokens" return here — a user with ONLY a web push subscription
  // (no Expo token at all) must still get pushed via sendWebPushToUsers below. `sent` reflects
  // Expo deliveries only; web push delivery isn't counted in it (matching the pre-existing
  // response shape callers already treat as "Expo delivery count").
  const rawTokens = ((tokens ?? []) as TokenRow[]).map((t) => t.push_token);
  let sent = 0;
  let expoFailed = false;

  if (rawTokens.length > 0) {
    const messages: ExpoPushMessage[] = rawTokens.map((token) => ({
      to: token,
      title,
      body: translatedBody,
      sound: 'default',
      channelId: 'default-v2',
      data: {
        notificationId: payload.notification_id,
        tripId: payload.trip_id,
        type: payload.type,
        relatedType: payload.related_type,
        relatedId: payload.related_id,
      },
    }));

    const expoResult = await sendToExpo(messages, rawTokens);
    sent = expoResult.sent;
    expoFailed = expoResult.failed;

    if (expoResult.staleTokens.length > 0) {
      await supabase
        .from('user_push_tokens')
        .delete()
        .eq('user_id', payload.user_id)
        .in('push_token', expoResult.staleTokens);
    }
  }

  await sendWebPushToUsers([payload.user_id], () => ({
    title,
    body: translatedBody,
    data: {
      notificationId: payload.notification_id,
      tripId: payload.trip_id,
      type: payload.type,
      relatedType: payload.related_type,
      relatedId: payload.related_id,
    },
  }));

  // Leave push_sent_at NULL on transient Expo 5xx/429/network failure so pg_cron retries.
  if (!expoFailed) {
    await markPushSent([payload.notification_id]);
  }

  return jsonResponse({ sent, ...(expoFailed ? { retried: true } : {}) }, expoFailed ? 502 : 200);
}

async function handleBatch(payload: BatchNotificationPayload): Promise<Response> {
  const {
    trip_id, type, title, body, related_type, related_id,
    notification_ids, user_ids,
    context_entity, context_trip, context_creator,
  } = payload;

  if (user_ids.length === 0) return jsonResponse({ sent: 0, reason: 'no_recipients' });

  // Skip rows already marked push_sent_at so retries never double-send.
  const { data: unsentRows } = await supabase
    .from('notifications')
    .select('id')
    .in('id', notification_ids)
    .is('push_sent_at', null);
  const unsentSet = new Set(((unsentRows ?? []) as { id: string }[]).map((r) => r.id));
  const pendingPairs = user_ids
    .map((uid, i) => ({ uid, nid: notification_ids[i] }))
    .filter((p) => p.nid && unsentSet.has(p.nid));
  if (pendingPairs.length === 0) {
    return jsonResponse({ sent: 0, reason: 'already_sent' });
  }
  const activeUserIds = pendingPairs.map((p) => p.uid);
  const activeNotifIds = pendingPairs.map((p) => p.nid);

  // Filter by notification preferences in one batch query.
  let eligibleUserIds = activeUserIds;
  const prefCol = preferenceColumn(type, related_type);
  if (prefCol !== null && trip_id !== null) {
    const { data: prefs } = await supabase
      .from('notification_preferences')
      .select(`user_id, ${prefCol}`)
      .in('user_id', activeUserIds)
      .eq('trip_id', trip_id);

    const disabledSet = new Set(
      (prefs as PrefRow[] ?? []).filter((p) => p[prefCol] === false).map((p) => p.user_id),
    );
    eligibleUserIds = activeUserIds.filter((uid) => !disabledSet.has(uid));
  }

  if (eligibleUserIds.length === 0) {
    await markPushSent(activeNotifIds);
    return jsonResponse({ sent: 0, reason: 'all_preferences_off' });
  }

  // All recipients in a batch share the same underlying message (related_id) — resolve
  // the decrypted preview once here rather than per recipient, and only once we know at
  // least one recipient will actually receive the push. See resolveChatPreview() above:
  // context_entity is always null for new_chat_message, by design.
  const chatPreview = await resolveChatPreview(type, related_id);
  const context: NotifContext = {
    entity: type === 'new_chat_message' ? chatPreview : context_entity,
    trip: context_trip,
    creator: context_creator,
  };

  // Fetch tokens and user locales for all eligible users in parallel.
  const [{ data: allTokens }, { data: userLocales }] = await Promise.all([
    supabase
      .from('user_push_tokens')
      .select('user_id, push_token')
      .in('user_id', eligibleUserIds),
    supabase
      .from('users')
      .select('id, locale')
      .in('id', eligibleUserIds),
  ]);

  // Build locale lookup map
  const localeMap = new Map<string, string>(
    ((userLocales ?? []) as { id: string; locale: string }[]).map((u) => [u.id, u.locale ?? 'en'])
  );

  const userToNotificationId = new Map(pendingPairs.map((p) => [p.uid, p.nid]));

  const typedTokens = (allTokens ?? []) as TokenRow[];
  const rawTokens = typedTokens.map((t) => t.push_token);
  let sent = 0;
  let expoFailed = false;

  if (typedTokens.length > 0) {
    const messages: ExpoPushMessage[] = typedTokens.map(({ push_token, user_id }, idx) => {
      const locale = localeMap.get(user_id) ?? 'en';
      const translated = translateNotification(type, locale, title, body, context, related_type);
      return {
        to: rawTokens[idx],
        title: translated.title,
        body: translated.body,
        sound: 'default',
        channelId: 'default-v2',
        data: {
          notificationId: userToNotificationId.get(user_id as string),
          tripId: trip_id,
          type,
          relatedType: related_type,
          relatedId: related_id,
        },
      };
    });

    const expoResult = await sendToExpo(messages, rawTokens);
    sent = expoResult.sent;
    expoFailed = expoResult.failed;

    if (expoResult.staleTokens.length > 0) {
      await supabase.from('user_push_tokens').delete().in('push_token', expoResult.staleTokens);
    }
  }

  await sendWebPushToUsers(eligibleUserIds, (userId) => {
    const locale = localeMap.get(userId) ?? 'en';
    const translated = translateNotification(type, locale, title, body, context, related_type);
    return {
      title: translated.title,
      body: translated.body,
      data: {
        notificationId: userToNotificationId.get(userId),
        tripId: trip_id,
        type,
        relatedType: related_type,
        relatedId: related_id,
      },
    };
  });

  if (!expoFailed) {
    await markPushSent(activeNotifIds);
  }

  return jsonResponse({ sent, ...(expoFailed ? { retried: true } : {}) }, expoFailed ? 502 : 200);
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  const authHeader = req.headers.get('Authorization');
  const pushSecret = Deno.env.get('PUSH_NOTIFICATION_SECRET');
  if (!authHeader || !pushSecret || !(await constantTimeEqual(authHeader, `Bearer ${pushSecret}`))) {
    return new Response('Unauthorized', { status: 401 });
  }

  const bodyResult = await readBoundedText(req, 256 * 1024);
  if (!bodyResult.ok) {
    return new Response(bodyResult.reason === 'too_large' ? 'Payload Too Large' : 'Bad Request', {
      status: bodyResult.reason === 'too_large' ? 413 : 400,
    });
  }

  let payload: NotificationPayload;
  try {
    payload = JSON.parse(bodyResult.text);
  } catch {
    return new Response('Bad Request', { status: 400 });
  }

  if (payload.batch === true) {
    return handleBatch(payload as BatchNotificationPayload);
  }
  return handleSingle(payload as SingleNotificationPayload);
});
