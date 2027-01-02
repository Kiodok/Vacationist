// Derived from latest SQL & API definitions:
//   - supabase/migrations/20270102180000_security_audit_concurrency_and_integrity.sql
//     (claim_shared_packing_item, unclaim_shared_packing_item)
//   - packages/api/src/recipes.ts (addRecipeToShoppingList, propagateIngredientDelete)
module shared_packing_and_recipes {
  type User = str

  type ShoppingRow = {
    id: str,
    title: str,
    qty: int,
    sourceRecipeId: str, // "" for manual item
    deleted: bool
  }

  pure val USERS: Set[User] = Set("alice", "bob")

  // Shared packing state (single who_has item).
  var claimedBy: str // "" when unclaimed
  var privateCopyDeleted: User -> bool
  var doubleClaimed: bool

  // Shopping list + recipe propagation state.
  var items: Set[ShoppingRow]
  var manualItemDeletedByRecipe: bool
  var manualItemTaggedWithRecipe: bool

  pure def findByTitle(s: Set[ShoppingRow], t: str): Set[ShoppingRow] =
    s.filter(r => r.title == t and not(r.deleted))

  action init = all {
    claimedBy' = "",
    privateCopyDeleted' = Map("alice" -> false, "bob" -> false),
    doubleClaimed' = false,
    items' = Set(
      { id: "manual-1", title: "milk", qty: 1, sourceRecipeId: "", deleted: false }
    ),
    manualItemDeletedByRecipe' = false,
    manualItemTaggedWithRecipe' = false
  }

  // claim_shared_packing_item (FOR UPDATE lock + restore soft-deleted personal copy).
  action claimItem(u: User): bool = {
    val already = claimedBy != ""
    all {
      USERS.contains(u),
      claimedBy == "",
      claimedBy' = u,
      privateCopyDeleted' = privateCopyDeleted.put(u, false),
      doubleClaimed' = (doubleClaimed or already),
      items' = items,
      manualItemDeletedByRecipe' = manualItemDeletedByRecipe,
      manualItemTaggedWithRecipe' = manualItemTaggedWithRecipe
    }
  }

  action unclaimItem(u: User): bool = all {
    claimedBy == u,
    claimedBy' = "",
    privateCopyDeleted' = privateCopyDeleted,
    doubleClaimed' = doubleClaimed,
    items' = items,
    manualItemDeletedByRecipe' = manualItemDeletedByRecipe,
    manualItemTaggedWithRecipe' = manualItemTaggedWithRecipe
  }

  action deletePrivateCopy(u: User): bool = all {
    not(privateCopyDeleted.get(u)),
    privateCopyDeleted' = privateCopyDeleted.put(u, true),
    claimedBy' = claimedBy,
    doubleClaimed' = doubleClaimed,
    items' = items,
    manualItemDeletedByRecipe' = manualItemDeletedByRecipe,
    manualItemTaggedWithRecipe' = manualItemTaggedWithRecipe
  }

  // addRecipeToShoppingList: merges matching title+unit WITHOUT overwriting source_recipe_id
  // on pre-existing manual items or another recipe's items.
  action addRecipeIngredient(recipeId: str, title: str, qty: int): bool = {
    val matches = findByTitle(items, title)
    val m = matches.fold(
      { id: "", title: "", qty: 0, sourceRecipeId: "", deleted: false },
      (_acc, x) => x
    )
    val updated = { ...m, qty: m.qty + qty }
    val newId = if (recipeId == "r1") (if (title == "milk") "r1-milk" else "r1-eggs") else (if (title == "milk") "r2-milk" else "r2-eggs")
    val newRow = { id: newId, title: title, qty: qty, sourceRecipeId: recipeId, deleted: false }
    all {
      qty > 0,
      items' = (if (matches.size() > 0) items.exclude(Set(m)).union(Set(updated)) else items.union(Set(newRow))),
      manualItemTaggedWithRecipe' = (manualItemTaggedWithRecipe or (matches.size() > 0 and m.id == "manual-1" and updated.sourceRecipeId != "")),
      claimedBy' = claimedBy,
      privateCopyDeleted' = privateCopyDeleted,
      doubleClaimed' = doubleClaimed,
      manualItemDeletedByRecipe' = manualItemDeletedByRecipe
    }
  }

  // propagateIngredientDelete: only soft-deletes items belonging to the matching recipeId.
  action deleteRecipeIngredient(recipeId: str, title: str): bool = {
    val victims = items.filter(r => not(r.deleted) and r.sourceRecipeId == recipeId and r.title == title)
    val nextItems = items.fold(Set(), (acc, r) =>
      if (victims.contains(r)) acc.union(Set({ ...r, deleted: true }))
      else acc.union(Set(r))
    )
    val hitManual = victims.exists(r => r.id == "manual-1")
    all {
      victims.size() > 0,
      items' = nextItems,
      manualItemDeletedByRecipe' = (manualItemDeletedByRecipe or hitManual),
      claimedBy' = claimedBy,
      privateCopyDeleted' = privateCopyDeleted,
      doubleClaimed' = doubleClaimed,
      manualItemTaggedWithRecipe' = manualItemTaggedWithRecipe
    }
  }

  action step = any {
    nondet u = oneOf(USERS)
    claimItem(u),
    nondet u = oneOf(USERS)
    unclaimItem(u),
    nondet u = oneOf(USERS)
    deletePrivateCopy(u),
    nondet rec = oneOf(Set("r1", "r2"))
    nondet t = oneOf(Set("milk", "eggs"))
    addRecipeIngredient(rec, t, 2),
    nondet rec = oneOf(Set("r1", "r2"))
    nondet t = oneOf(Set("milk", "eggs"))
    deleteRecipeIngredient(rec, t)
  }

  // Invariant 1: At most one user holds a claim on a who_has shared packing item.
  val invSingleClaimer = not(doubleClaimed)

  // Invariant 2: A manual shopping item is never tagged with a recipe's source_recipe_id.
  val invManualNeverTagged = not(manualItemTaggedWithRecipe) and
    items.forall(r => r.id != "manual-1" or r.sourceRecipeId == "")

  // Invariant 3: Deleting a recipe ingredient never soft-deletes a manual shopping item.
  val invManualNeverDeletedByRecipe = not(manualItemDeletedByRecipe) and
    items.forall(r => r.id != "manual-1" or not(r.deleted))

  // Invariant 4: No duplicate active shopping items share the same title.
  val invNoDuplicateActiveTitles =
    Set("milk", "eggs").forall(t => findByTitle(items, t).size() <= 1)

  val allInvariants =
    invSingleClaimer and
    invManualNeverTagged and
    invManualNeverDeletedByRecipe and
    invNoDuplicateActiveTitles
}
