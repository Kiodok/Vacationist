import { useState } from 'react';
import { View, Text, Pressable, TouchableOpacity, ActivityIndicator, Linking } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { UseMutationResult } from '@tanstack/react-query';
import { colors, ThemedIcon } from '@vacationist/ui';
import { useToastStore } from '../../../stores/toastStore';
import { isMutationBusy } from '../../../utils/mutationStatus';
import { pickDocumentFile, readFileAsArrayBuffer, DocumentTooLargeError, UnsupportedDocumentTypeError } from '../../../utils/documentPicker';

// `leg` (v1.39.6) is only meaningful for flight tickets — ActivityDocument and public-transport
// uploads never set it, so their mutationFns simply ignore the extra property.
type UploadTicketArgs = { passengerUserId: string; fileData: Blob | ArrayBuffer; fileName: string; mimeType: string; leg?: 'outbound' | 'return' };
type DeleteTicketArgs = { documentId: string; storagePath: string };

/** Structural subset shared by TransferDocument and ActivityDocument — the only fields this
 * component actually reads. Lets both entity types' concrete document rows flow in without a
 * shared base type. `leg` is optional since ActivityDocument has no such column. */
interface DocumentLike {
  id: string;
  user_id: string;
  storage_path: string;
  mime_type: string;
  leg?: 'outbound' | 'return';
}

interface TicketsSectionProps<TDoc extends DocumentLike> {
  documents: TDoc[] | undefined;
  uploadMutation: UseMutationResult<TDoc, unknown, UploadTicketArgs>;
  deleteMutation: UseMutationResult<void, unknown, DeleteTicketArgs>;
  /** Every trip member, not just assigned passengers — a ticket can be attached before formal
   * passenger assignment (flights) or is open to everyone (public transport/activities, no
   * passenger concept at all). */
  members: { user_id: string; name: string }[];
  currentUserId: string | undefined;
  /** Organizer — allowed to upload/replace/delete any member's ticket, not just their own. */
  isOrganizer: boolean;
  /** i18n namespace to read field/action/toast/confirm strings from. Defaults to 'transfer'
   * (flight/public-transport tickets); activities documents pass 'activities'. Same key names
   * are expected to exist in both namespaces, worded for that namespace's content. */
  namespace?: 'transfer' | 'activities';
  /** Mints a signed URL for a document's storage_path — bucket-specific, so callers supply it
   * (getTransferDocumentUrl for flights/PT, getActivityDocumentUrl for activities). */
  getDocumentUrl: (storagePath: string) => Promise<string>;
  /** v1.39.6: a round-trip flight renders two `<TicketsSection>` instances, one per leg — this
   * filters `documents` down to that leg and is threaded into the upload mutation so a new ticket
   * lands on the right leg. Omitted for every other caller (public transport, activities), which
   * have no leg concept at all. */
  leg?: 'outbound' | 'return';
  /** Overrides the default `t('field.ticket')` heading — used for the per-leg headings on a
   * round-trip flight ("Outbound tickets" / "Return tickets"). */
  label?: string;
}

/**
 * Generic per-passenger ticket row list, shared by FlightTicketsSection,
 * PublicTransportTicketsSection and ActivityDocumentsSection — these were previously
 * near-identical copies of this exact component, differing only in which entity-specific hooks
 * fed the query/mutations in. Callers own the hooks (each entity type has its own query key /
 * RPC), this component owns only the upload/open/delete UI and interaction logic.
 */
export function TicketsSection<TDoc extends DocumentLike>({ documents, uploadMutation, deleteMutation, members, currentUserId, isOrganizer, namespace = 'transfer', getDocumentUrl, leg, label }: TicketsSectionProps<TDoc>) {
  const { t } = useTranslation(namespace);
  const { t: tCommon } = useTranslation('common');
  const addToast = useToastStore((s) => s.addToast);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [openingUserId, setOpeningUserId] = useState<string | null>(null);
  // Alert.alert is a documented no-op on react-native-web, so a per-row inline confirm is used
  // instead — same fix and reasoning as ExpenseDocumentsSection.
  const [confirmingDeleteUserId, setConfirmingDeleteUserId] = useState<string | null>(null);

  // `leg` undefined (every caller except a round-trip flight) means "don't filter" — a document
  // with no leg column (ActivityDocument) or the single-leg case both pass through unfiltered.
  const relevantDocuments = leg ? (documents ?? []).filter((d) => (d.leg ?? 'outbound') === leg) : (documents ?? []);
  const documentsByUserId = new Map(relevantDocuments.map((d) => [d.user_id, d]));

  const handleUpload = async (passengerUserId: string) => {
    try {
      const file = await pickDocumentFile();
      if (!file) return;
      setBusyUserId(passengerUserId);
      const fileData = await readFileAsArrayBuffer(file.uri);
      uploadMutation.mutate(
        { passengerUserId, fileData, fileName: file.fileName, mimeType: file.mimeType, leg },
        { onSettled: () => setBusyUserId(null) },
      );
    } catch (err) {
      setBusyUserId(null);
      if (err instanceof DocumentTooLargeError) {
        addToast('error', t('toast.documentTooLarge'));
      } else if (err instanceof UnsupportedDocumentTypeError) {
        addToast('error', t('toast.documentUnsupportedType'));
      } else {
        addToast('error', t('toast.documentUploadFailed'));
      }
    }
  };

  const handleOpen = async (userId: string, storagePath: string) => {
    setOpeningUserId(userId);
    try {
      const url = await getDocumentUrl(storagePath);
      await Linking.openURL(url);
    } catch {
      addToast('error', t('toast.documentOpenFailed'));
    } finally {
      setOpeningUserId(null);
    }
  };

  const handleConfirmDelete = (documentId: string, storagePath: string) => {
    deleteMutation.mutate({ documentId, storagePath });
    setConfirmingDeleteUserId(null);
  };

  return (
    <View className="gap-xs">
      <Text className="text-label text-text-muted uppercase">{label ?? t('field.ticket')}</Text>
      <View className="gap-xs">
        {members.map((member) => {
          const doc = documentsByUserId.get(member.user_id);
          const canManage = isOrganizer || member.user_id === currentUserId;
          const isBusy = busyUserId === member.user_id && isMutationBusy(uploadMutation);
          const isConfirming = confirmingDeleteUserId === member.user_id;

          if (isConfirming && doc) {
            return (
              <View key={member.user_id} className="flex-row items-center gap-sm px-sm py-xs rounded-sm bg-surface">
                <Text className="text-body-small text-text-secondary flex-1" numberOfLines={1}>
                  {t('confirm.deleteDocument')}
                </Text>
                <Pressable onPress={() => setConfirmingDeleteUserId(null)} className="px-sm py-xs rounded-sm bg-surface-elevated">
                  <Text className="text-body-small text-text-secondary">{tCommon('button.cancel')}</Text>
                </Pressable>
                <Pressable onPress={() => handleConfirmDelete(doc.id, doc.storage_path)} className="px-sm py-xs rounded-sm bg-danger">
                  <Text className="text-body-small text-white font-semibold">{tCommon('button.delete')}</Text>
                </Pressable>
              </View>
            );
          }

          return (
            // TouchableOpacity + static styles throughout, not Pressable + function style: a
            // function `style` prop on a flex-row Pressable doesn't lay out reliably on Android
            // (see the pressable-flex-android note) — that's what hid the Replace/Delete controls
            // on the ticket rows.
            <View key={member.user_id} className="flex-row items-center gap-xs px-sm rounded-sm bg-surface" style={{ minHeight: 44 }}>
              {doc ? (
                <>
                  {/* The whole name + icon region opens the document — a bare 16px icon was too
                     small a target next to the Replace button (v1.33.0 fix). */}
                  <TouchableOpacity
                    activeOpacity={0.6}
                    onPress={() => handleOpen(member.user_id, doc.storage_path)}
                    style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 }}
                  >
                    {openingUserId === member.user_id ? (
                      <ActivityIndicator size="small" color={colors.primary} />
                    ) : (
                      <ThemedIcon name={doc.mime_type.startsWith('image/') ? 'image-outline' : 'document-text-outline'} size={20} color={colors.primary} />
                    )}
                    <Text className="text-body-small text-text-secondary" style={{ flex: 1 }} numberOfLines={1}>
                      {member.name}
                    </Text>
                  </TouchableOpacity>
                  {canManage && (
                    <TouchableOpacity
                      activeOpacity={0.6}
                      onPress={() => handleUpload(member.user_id)}
                      disabled={isBusy}
                      hitSlop={8}
                      style={{ paddingHorizontal: 8, paddingVertical: 10, opacity: isBusy ? 0.6 : 1 }}
                    >
                      {isBusy ? <ActivityIndicator size="small" color={colors.primary} /> : (
                        <Text className="text-primary text-body-small font-medium">{t('action.replaceTicket')}</Text>
                      )}
                    </TouchableOpacity>
                  )}
                  {canManage && (
                    <TouchableOpacity
                      activeOpacity={0.6}
                      onPress={() => setConfirmingDeleteUserId(member.user_id)}
                      hitSlop={8}
                      style={{ paddingHorizontal: 8, paddingVertical: 10 }}
                    >
                      <ThemedIcon name="trash-outline" size={18} color={colors.danger} />
                    </TouchableOpacity>
                  )}
                </>
              ) : (
                <>
                  <Text className="text-body-small text-text-secondary" style={{ flex: 1, paddingVertical: 10 }} numberOfLines={1}>
                    {member.name}
                  </Text>
                  {canManage ? (
                    <TouchableOpacity
                      activeOpacity={0.6}
                      onPress={() => handleUpload(member.user_id)}
                      disabled={isBusy}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 10, opacity: isBusy ? 0.6 : 1 }}
                    >
                      {isBusy ? (
                        <ActivityIndicator size="small" color={colors.primary} />
                      ) : (
                        <ThemedIcon name="add-circle-outline" size={18} color={colors.primary} />
                      )}
                      <Text className="text-primary text-body-small font-medium">{t('action.addTicket')}</Text>
                    </TouchableOpacity>
                  ) : (
                    <Text className="text-body-small text-text-muted" style={{ paddingVertical: 10 }}>{t('field.noTicket')}</Text>
                  )}
                </>
              )}
            </View>
          );
        })}
      </View>
    </View>
  );
}
