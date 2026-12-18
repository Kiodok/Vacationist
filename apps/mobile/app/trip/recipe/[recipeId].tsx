import { useState, useRef, useCallback } from 'react';
import { View, Text, ActivityIndicator, Pressable, KeyboardAvoidingView, Platform, StatusBar, TextInput, RefreshControl, type ViewInstance } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { useTranslation } from 'react-i18next';
import type { RecipeIngredient, UpdateRecipeIngredientInput } from '@vacationist/types';
import { useRecipe, useUpdateRecipe, useDeleteRecipe } from '../../../src/features/recipes/hooks/useRecipes';
import { useAddIngredient, useUpdateIngredient, useDeleteIngredient } from '../../../src/features/recipes/hooks/useRecipeIngredients';
import { useAddRecipeToShoppingList } from '../../../src/features/recipes/hooks/useAddToShoppingList';
import { useIngredientsRealtime } from '../../../src/features/recipes/hooks/useIngredientsRealtime';
import { useShoppingLists } from '../../../src/features/shopping/hooks/useShoppingLists';
import { useCurrentMemberRole } from '../../../src/features/trips/hooks/useMembers';
import { useAuthStore } from '../../../src/stores/authStore';
import { IngredientRow } from '../../../src/features/recipes/components/IngredientRow';
import { AddIngredientInput } from '../../../src/features/recipes/components/AddIngredientInput';
import { EditRecipeSheet } from '../../../src/features/recipes/components/EditRecipeSheet';
import { AddToShoppingListSheet } from '../../../src/features/recipes/components/AddToShoppingListSheet';
import { colors, ThemedIcon } from '@vacationist/ui';
import { isMutationBusy } from '../../../src/utils/mutationStatus';
import { getQueryDisplayState } from '../../../src/hooks/useOfflineAwareQuery';
import { OfflineEmptyState } from '../../../src/components/OfflineEmptyState';
import { QueryErrorState } from '../../../src/components/QueryErrorState';
import { GuestActionNudge } from '../../../src/features/profile/components/GuestActionNudge';
import { GuestUpgradeSheet } from '../../../src/features/profile/components/GuestUpgradeSheet';
import { trackFeatureEvent } from '../../../src/utils/trackFeatureEvent';

export default function RecipeDetail() {
  const { t } = useTranslation('recipes');
  const { t: tCommon } = useTranslation("common");
  const { recipeId, tripId } = useLocalSearchParams<{ recipeId: string; tripId: string }>();
  const router = useRouter();
  const user = useAuthStore((s) => s.user);

  const goBackToTrip = () => {
    router.replace(`/trip/${tripId}?tab=Shopping&view=recipes`);
  };

  const recipeQuery = useRecipe(recipeId!);
  const { data: recipe, refetch } = recipeQuery;
  const ux = getQueryDisplayState(recipeQuery);
  const { data: role } = useCurrentMemberRole(tripId!);
  const { data: shoppingLists } = useShoppingLists(tripId!);
  const updateRecipeMut = useUpdateRecipe(tripId!);
  const deleteRecipeMut = useDeleteRecipe(tripId!);
  const addIngredientMut = useAddIngredient(recipeId!, tripId!);
  const updateIngredientMut = useUpdateIngredient(recipeId!, tripId!);
  const deleteIngredientMut = useDeleteIngredient(recipeId!, tripId!);
  const addToListMut = useAddRecipeToShoppingList(tripId!);

  useIngredientsRealtime(recipeId!, tripId!);

  const [showEdit, setShowEdit] = useState(false);
  const [showAddToList, setShowAddToList] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editingIngredient, setEditingIngredient] = useState<RecipeIngredient | null>(null);
  const [showGuestUpgrade, setShowGuestUpgrade] = useState(false);
  const openGuestUpgrade = () => {
    trackFeatureEvent('guest_upgrade_prompted');
    setShowGuestUpgrade(true);
  };

  const kavContainerRef = useRef<ViewInstance>(null);
  const [kavOffset, setKavOffset] = useState(0);
  const handleKavLayout = useCallback(() => {
    kavContainerRef.current?.measureInWindow((_x, y) => {
      const statusBar = Platform.OS === 'android' ? (StatusBar.currentHeight ?? 0) : 0;
      setKavOffset(y + statusBar);
    });
  }, []);

  const canEdit = role === 'organizer' || recipe?.created_by === user?.id;
  const canDelete = role === 'organizer' || recipe?.created_by === user?.id;
  const isGuest = role === 'guest';

  const handleAddIngredient = (title: string, quantity: number | null, unit: string | null) => {
    addIngredientMut.mutate({ title, quantity, unit });
  };

  const handleAddToShoppingList = (shoppingListId: string, targetServings: number) => {
    setShowAddToList(false);
    addToListMut.mutate({ recipeId: recipeId!, shoppingListId, targetServings });
  };

  if (ux.showSkeleton) {
    return (
      <SafeAreaView className="flex-1 bg-background items-center justify-center">
        <ActivityIndicator color={colors.primary} size="large" />
      </SafeAreaView>
    );
  }

  if (ux.showOfflineEmpty) {
    return (
      <SafeAreaView className="flex-1 bg-background">
        <OfflineEmptyState onRetry={refetch} />
      </SafeAreaView>
    );
  }

  if (ux.showError) {
    return (
      <SafeAreaView className="flex-1 bg-background">
        <QueryErrorState onRetry={refetch} />
      </SafeAreaView>
    );
  }

  if (!recipe) {
    return (
      <SafeAreaView className="flex-1 bg-background items-center justify-center px-md gap-md">
        <Text className="text-text-secondary text-body text-center">Recipe not found.</Text>
        <Pressable onPress={goBackToTrip} className="px-lg py-sm rounded-md bg-surface border border-border">
          <Text className="text-text-primary text-body">Go back</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      {/* Header */}
      <View className="flex-row items-center px-md pt-md pb-sm gap-sm">
        <Pressable onPress={goBackToTrip} className="p-xs">
          <ThemedIcon name="arrow-back" size={24} color={colors.textPrimary} />
        </Pressable>
        <View className="flex-1">
          <Text className="text-heading-m text-text-primary" numberOfLines={1}>
            {recipe.title}
          </Text>
          <Text className="text-body-small text-text-secondary">
            {t('card.servings', { count: recipe.servings })} · {t('card.ingredients', { count: recipe.ingredient_count })}
          </Text>
        </View>
        <View className="flex-row items-center gap-xs">
          {!isGuest ? (
            <Pressable
              onPress={() => setShowAddToList(true)}
              className="p-xs"
              style={({ pressed }) => ({ opacity: pressed ? 0.5 : 0.7 })}
            >
              <ThemedIcon name="cart-outline" size={22} color={colors.primary} />
            </Pressable>
          ) : (
            <GuestActionNudge onPress={openGuestUpgrade} />
          )}
          {canEdit && (
            <Pressable
              onPress={() => setShowEdit(true)}
              className="p-xs"
              style={({ pressed }) => ({ opacity: pressed ? 0.5 : 0.7 })}
            >
              <ThemedIcon name="create-outline" size={20} color="#A0A0A0" />
            </Pressable>
          )}
          {canDelete && (
            <Pressable
              onPress={() => setConfirmDelete(true)}
              className="p-xs"
              style={({ pressed }) => ({ opacity: pressed ? 0.5 : 0.7 })}
            >
              <ThemedIcon name="trash-outline" size={20} color={colors.danger} />
            </Pressable>
          )}
        </View>
      </View>

      {/* Description */}
      {recipe.description && (
        <View className="px-md pb-sm">
          <Text className="text-body-small text-text-secondary">{recipe.description}</Text>
        </View>
      )}

      {/* Delete confirmation */}
      {confirmDelete && (
        <View className="flex-row items-center justify-center gap-sm px-md py-sm bg-surface border-b border-border">
          <Text className="text-text-secondary text-body-small">{t('confirm.delete')}</Text>
          <Pressable
            onPress={() => {
              setConfirmDelete(false);
              deleteRecipeMut.mutate(recipeId!);
              goBackToTrip();
            }}
            className="px-md py-xs rounded-sm bg-danger/20"
          >
            <Text className="text-danger text-body-small font-semibold">{t('confirm.deleteYes')}</Text>
          </Pressable>
          <Pressable onPress={() => setConfirmDelete(false)} className="px-md py-xs rounded-sm">
            <Text className="text-text-secondary text-body-small">{tCommon('button.cancel')}</Text>
          </Pressable>
        </View>
      )}

      {/* Ingredient inline edit */}
      {editingIngredient && canEdit && (
        <EditIngredientInline
          ingredient={editingIngredient}
          onSave={(input) => {
            setEditingIngredient(null);
            updateIngredientMut.mutate({ ingredientId: editingIngredient.id, input });
          }}
          onCancel={() => setEditingIngredient(null)}
          isPending={isMutationBusy(updateIngredientMut)}
        />
      )}

      {/* Ingredients list */}
      <View ref={kavContainerRef} onLayout={handleKavLayout} collapsable={false} className="flex-1">
      <KeyboardAvoidingView
        className="flex-1"
        behavior="padding"
        keyboardVerticalOffset={kavOffset}
      >
        <View className="px-md pt-sm pb-xs">
          <Text className="text-label text-text-muted uppercase">{t('field.ingredientName')}</Text>
        </View>

        <FlashList
          data={recipe.recipe_ingredients}
          keyExtractor={(item) => item.id}
          contentContainerStyle={recipe.recipe_ingredients.length === 0 ? { flex: 1 } : undefined}
          ListEmptyComponent={
            <View className="flex-1 items-center justify-center px-xl gap-sm">
              <ThemedIcon name="nutrition-outline" size={40} color="#5C5C5C" />
              <Text className="text-body text-text-secondary text-center">
                {t('noItemsToAdd')}
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <IngredientRow
              ingredient={item}
              canEdit={canEdit}
              onEdit={canEdit ? () => setEditingIngredient(item) : undefined}
              onDelete={canEdit ? () => deleteIngredientMut.mutate(item.id) : undefined}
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

        {!isGuest ? (
          <AddIngredientInput
            onAdd={handleAddIngredient}
            isPending={isMutationBusy(addIngredientMut)}
          />
        ) : (
          <View className="px-md py-sm">
            <GuestActionNudge onPress={openGuestUpgrade} />
          </View>
        )}
      </KeyboardAvoidingView>
      </View>

      {/* Sheets */}
      {showEdit && (
        <EditRecipeSheet
          visible={showEdit}
          recipe={recipe}
          onClose={() => setShowEdit(false)}
          onSubmit={(input) => {
            setShowEdit(false);
            updateRecipeMut.mutate({ recipeId: recipeId!, input });
          }}
          isPending={isMutationBusy(updateRecipeMut)}
        />
      )}

      {showAddToList && (
        <AddToShoppingListSheet
          visible={showAddToList}
          onClose={() => setShowAddToList(false)}
          shoppingLists={shoppingLists ?? []}
          defaultServings={recipe.servings}
          onSubmit={handleAddToShoppingList}
          isPending={isMutationBusy(addToListMut)}
        />
      )}

      <GuestUpgradeSheet visible={showGuestUpgrade} onClose={() => setShowGuestUpgrade(false)} />
    </SafeAreaView>
  );
}

function EditIngredientInline({
  ingredient,
  onSave,
  onCancel,
  isPending,
}: {
  ingredient: RecipeIngredient;
  onSave: (input: UpdateRecipeIngredientInput) => void;
  onCancel: () => void;
  isPending: boolean;
}) {
  const { t } = useTranslation("recipes");
  const { t: tCommon } = useTranslation("common");
  const [title, setTitle] = useState(ingredient.title);
  const [quantity, setQuantity] = useState(ingredient.quantity?.toString() ?? '');
  const [unit, setUnit] = useState(ingredient.unit ?? '');

  const handleSave = () => {
    const parsedQty = quantity.trim() ? parseFloat(quantity.trim()) : null;
    onSave({
      title: title.trim() || undefined,
      quantity: parsedQty != null && !isNaN(parsedQty) ? parsedQty : null,
      unit: unit.trim() || null,
    });
  };

  return (
    <View className="px-md py-sm bg-surface border-b border-border gap-sm">
      <View className="flex-row items-center justify-between">
        <Text className="text-body-small text-text-secondary">{t('field.ingredientName')}</Text>
        <View className="flex-row gap-sm">
          <Pressable onPress={onCancel}>
            <Text className="text-text-secondary text-body-small">{tCommon('button.cancel')}</Text>
          </Pressable>
          <Pressable onPress={handleSave} disabled={isPending}>
            <Text className="text-primary text-body-small font-semibold">
              {isPending ? tCommon('label.saving') : tCommon('button.save')}
            </Text>
          </Pressable>
        </View>
      </View>
      <View className="flex-row gap-sm">
        <TextInput
          className="flex-1 bg-surface-elevated border border-border rounded-sm px-md py-xs text-text-primary text-body-small"
          value={title}
          onChangeText={setTitle}
          placeholder={t('field.ingredientName')}
          placeholderTextColor="#5C5C5C"
          maxLength={100}
          autoFocus
        />
        <TextInput
          className="w-[70px] bg-surface-elevated border border-border rounded-sm px-sm py-xs text-text-primary text-body-small"
          value={quantity}
          onChangeText={setQuantity}
          placeholder={t('field.quantity')}
          placeholderTextColor="#5C5C5C"
          keyboardType="decimal-pad"
        />
        <TextInput
          className="w-[70px] bg-surface-elevated border border-border rounded-sm px-sm py-xs text-text-primary text-body-small"
          value={unit}
          onChangeText={setUnit}
          placeholder={t('field.unit')}
          placeholderTextColor="#5C5C5C"
          maxLength={50}
        />
      </View>
    </View>
  );
}
