import { useState, useRef, useCallback } from 'react';
import { View, Text, ActivityIndicator, Pressable, KeyboardAvoidingView, Platform, StatusBar, RefreshControl, type ViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';
import { FlashList } from '@shopify/flash-list';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';

import type { ShoppingItem, UpdateShoppingItemInput } from '@vacationist/types';
import { useShoppingItems, useCreateShoppingItem, useUpdateShoppingItem, useDeleteShoppingItem } from '../../../src/features/shopping/hooks/useShoppingItems';
import { useShoppingRealtime } from '../../../src/features/shopping/hooks/useShoppingRealtime';
import { useShoppingLists, useUpdateShoppingList, useDeleteShoppingList, useArchiveShoppingList, useUnarchiveShoppingList } from '../../../src/features/shopping/hooks/useShoppingLists';
import { useCurrentMemberRole } from '../../../src/features/trips/hooks/useMembers';
import { useAuthStore } from '../../../src/stores/authStore';
import { ShoppingItemRow } from '../../../src/features/shopping/components/ShoppingItemRow';
import { AddShoppingItemInput } from '../../../src/features/shopping/components/AddShoppingItemInput';
import { EditShoppingItemSheet } from '../../../src/features/shopping/components/EditShoppingItemSheet';
import { EditShoppingListSheet } from '../../../src/features/shopping/components/EditShoppingListSheet';
import { colors, ThemedIcon, useThemeColors } from '@vacationist/ui';
import { isMutationBusy } from '../../../src/utils/mutationStatus';
import { createClientId } from '../../../src/utils/optimisticId';
import { getQueryDisplayState } from '../../../src/hooks/useOfflineAwareQuery';
import { OfflineEmptyState } from '../../../src/components/OfflineEmptyState';
import { QueryErrorState } from '../../../src/components/QueryErrorState';

export default function ShoppingListDetail() {
  const { listId, tripId } = useLocalSearchParams<{ listId: string; tripId: string }>();
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const { t } = useTranslation('shopping');
  const { t: tCommon } = useTranslation('common');
  const themeColors = useThemeColors();

  const goBackToTrip = () => {
    if (Platform.OS === 'web') {
      router.replace(`/trip/${tripId}?tab=Shopping`);
    } else {
      router.back();
    }
  };

  const { data: lists } = useShoppingLists(tripId!);
  const list = lists?.find((l) => l.id === listId);

  const itemsQuery = useShoppingItems(listId!);
  const { data: items, refetch } = itemsQuery;
  const ux = getQueryDisplayState(itemsQuery);
  const { data: role } = useCurrentMemberRole(tripId!);
  const createItem = useCreateShoppingItem();
  const updateItem = useUpdateShoppingItem();
  const deleteItem = useDeleteShoppingItem();
  const deleteList = useDeleteShoppingList();
  const archiveList = useArchiveShoppingList();
  const unarchiveList = useUnarchiveShoppingList();

  useShoppingRealtime(listId!);

  const updateList = useUpdateShoppingList();
  const [editingItem, setEditingItem] = useState<ShoppingItem | null>(null);
  const [showEditList, setShowEditList] = useState(false);
  const [confirmDeleteList, setConfirmDeleteList] = useState(false);

  const kavContainerRef = useRef<ViewInstance>(null);
  const [kavOffset, setKavOffset] = useState(0);
  const handleKavLayout = useCallback(() => {
    kavContainerRef.current?.measureInWindow((_x, y) => {
      const statusBar = Platform.OS === 'android' ? (StatusBar.currentHeight ?? 0) : 0;
      setKavOffset(y + statusBar);
    });
  }, []);

  const isArchived = !!list?.archived_at;
  const canManageList = role === 'organizer' || list?.created_by === user?.id;

  const canEditItem = (item: ShoppingItem) =>
    role === 'organizer' || (role === 'participant' && item.created_by === user?.id);
  const canDeleteItem = (item: ShoppingItem) =>
    role === 'organizer' || (role === 'participant' && item.created_by === user?.id);

  const handleToggle = (item: ShoppingItem) => {
    const newStatus = item.status === 'open' ? 'bought' : 'open';
    updateItem.mutate({ itemId: item.id, listId: listId!, tripId: tripId!, input: { status: newStatus } });
  };

  const handleAdd = (title: string) => {
    createItem.mutate({ listId: listId!, tripId: tripId!, input: { title }, id: createClientId() });
  };

  const handleEditSubmit = (input: UpdateShoppingItemInput) => {
    if (!editingItem) return;
    setEditingItem(null);
    updateItem.mutate({ itemId: editingItem.id, listId: listId!, tripId: tripId!, input });
  };

  const handleDelete = () => {
    if (!editingItem) return;
    setEditingItem(null);
    deleteItem.mutate({ itemId: editingItem.id, listId: listId!, tripId: tripId! });
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      {/* Header */}
      <View className="flex-row items-center px-md pt-md pb-sm gap-sm">
        <Pressable onPress={() => goBackToTrip()} className="p-xs">
          <ThemedIcon name="arrow-back" size={24} color={themeColors.textPrimary} />
        </Pressable>
        <View className="flex-1">
          <Text className="text-heading-m text-text-primary" numberOfLines={1}>
            {list?.title ?? 'Shopping List'}
          </Text>
          {items && items.length > 0 && (
            <Text className="text-body-small text-text-secondary">
              {items.filter((i) => i.status === 'bought').length === items.length
                ? t('card.allDone')
                : t('card.progress', { bought: items.filter((i) => i.status === 'bought').length, total: items.length })}
            </Text>
          )}
        </View>
        {canManageList && (
          <View className="flex-row items-center gap-xs">
            <Pressable
              onPress={() => setShowEditList(true)}
              className="p-xs"
              style={({ pressed }) => ({ opacity: pressed ? 0.5 : 0.7 })}
            >
              <ThemedIcon name="create-outline" size={20} color={colors.primary} />
            </Pressable>
            {isArchived ? (
              <Pressable
                onPress={() => unarchiveList.mutate({ listId: listId!, tripId: tripId! })}
                className="p-xs"
                style={({ pressed }) => ({ opacity: pressed ? 0.5 : 0.7 })}
              >
                <ThemedIcon name="arrow-undo-outline" size={20} color="#A0A0A0" />
              </Pressable>
            ) : (
              <Pressable
                onPress={() => {
                  archiveList.mutate({ listId: listId!, tripId: tripId! });
                  goBackToTrip();
                }}
                className="p-xs"
                style={({ pressed }) => ({ opacity: pressed ? 0.5 : 0.7 })}
              >
                <ThemedIcon name="archive-outline" size={20} color="#A0A0A0" />
              </Pressable>
            )}
            <Pressable
              onPress={() => setConfirmDeleteList(true)}
              className="p-xs"
              style={({ pressed }) => ({ opacity: pressed ? 0.5 : 0.7 })}
            >
              <ThemedIcon name="trash-outline" size={20} color={colors.danger} />
            </Pressable>
          </View>
        )}
      </View>

      {confirmDeleteList && (
        <View className="flex-row items-center justify-center gap-sm px-md py-sm bg-surface border-b border-border">
          <Text className="text-text-secondary text-body-small">{t('confirm.deleteList')}</Text>
          <Pressable
            onPress={() => {
              setConfirmDeleteList(false);
              deleteList.mutate({ listId: listId!, tripId: tripId! });
              goBackToTrip();
            }}
            className="px-md py-xs rounded-sm bg-danger/20"
          >
            <Text className="text-danger text-body-small font-semibold">{t('confirm.deleteYes')}</Text>
          </Pressable>
          <Pressable
            onPress={() => setConfirmDeleteList(false)}
            className="px-md py-xs rounded-sm"
          >
            <Text className="text-text-secondary text-body-small">{tCommon('button.cancel')}</Text>
          </Pressable>
        </View>
      )}

      <View ref={kavContainerRef} onLayout={handleKavLayout} collapsable={false} className="flex-1">
      <KeyboardAvoidingView
        className="flex-1"
        behavior="padding"
        keyboardVerticalOffset={kavOffset}
      >
        {ux.showSkeleton ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : ux.showOfflineEmpty ? (
          <OfflineEmptyState onRetry={refetch} />
        ) : ux.showError ? (
          <QueryErrorState onRetry={refetch} />
        ) : (
          <FlashList
            data={items}
            keyExtractor={(item) => item.id}
            contentContainerStyle={items?.length === 0 ? { flex: 1 } : undefined}
            ListEmptyComponent={
              <View className="flex-1 items-center justify-center px-xl gap-sm">
                <ThemedIcon name="basket-outline" size={40} color="#5C5C5C" />
                <Text className="text-body text-text-secondary text-center">
                  {t('list.emptyItems')}
                </Text>
              </View>
            }
            renderItem={({ item }) => (
              <ShoppingItemRow
                item={item}
                onToggle={() => handleToggle(item)}
                onDelete={canDeleteItem(item) ? () => deleteItem.mutate({ itemId: item.id, listId: listId!, tripId: tripId! }) : undefined}
                onLongPress={() => setEditingItem(item)}
              />
            )}
            refreshControl={
              <RefreshControl
                refreshing={ux.refreshing}
                onRefresh={() => { void refetch(); }}
                tintColor={colors.primary}
                colors={[colors.primary]}
              />
            }
          />
        )}

        <AddShoppingItemInput
          onAdd={handleAdd}
          isPending={isMutationBusy(createItem)}
        />
      </KeyboardAvoidingView>
      </View>

      {editingItem && (
        <EditShoppingItemSheet
          visible={!!editingItem}
          onClose={() => setEditingItem(null)}
          onSubmit={handleEditSubmit}
          onDelete={handleDelete}
          isPending={isMutationBusy(updateItem)}
          item={editingItem}
          canEdit={canEditItem(editingItem)}
          canDelete={canDeleteItem(editingItem)}
        />
      )}

      <EditShoppingListSheet
        visible={showEditList}
        onClose={() => setShowEditList(false)}
        onSubmit={(input) => {
          setShowEditList(false);
          updateList.mutate({ listId: listId!, tripId: tripId!, input });
        }}
        isPending={isMutationBusy(updateList)}
        currentTitle={list?.title ?? ''}
      />
    </SafeAreaView>
  );
}
