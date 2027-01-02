import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fc from 'fast-check';

const mockReadStoredSession = vi.fn();

// Minimal in-memory Supabase stub for model-based testing of recipes & session guards.
interface FakeShoppingItem {
  id: string;
  shopping_list_id: string;
  title: string;
  quantity: number | null;
  unit: string | null;
  position: number;
  source_recipe_id: string | null;
  source_ingredient_id: string | null;
  created_by: string;
  deleted_at: string | null;
}

interface FakeRecipe {
  id: string;
  servings: number;
  recipe_ingredients: { id: string; title: string; quantity: number | null; unit: string | null; sort_order: number }[];
}

let dbShoppingItems: FakeShoppingItem[] = [];
let dbRecipes = new Map<string, FakeRecipe>();
let nextId = 1;

function makeQuery(table: string) {
  const filters: ((row: Record<string, unknown>) => boolean)[] = [];
  let pendingUpdate: Record<string, unknown> | null = null;
  let pendingInsert: Record<string, unknown> | null = null;
  let singleMode = false;

  const getRows = (): Record<string, unknown>[] =>
    table === 'shopping_items'
      ? (dbShoppingItems as unknown as Record<string, unknown>[])
      : table === 'recipes'
        ? ([...dbRecipes.values()] as unknown as Record<string, unknown>[])
        : [];

  const execute = async () => {
    if (pendingInsert && table === 'shopping_items') {
      const row: FakeShoppingItem = {
        id: `item-${nextId++}`,
        shopping_list_id: String(pendingInsert.shopping_list_id),
        title: String(pendingInsert.title),
        quantity: (pendingInsert.quantity as number | null) ?? null,
        unit: (pendingInsert.unit as string | null) ?? null,
        position: Number(pendingInsert.position ?? 0),
        source_recipe_id: (pendingInsert.source_recipe_id as string | null) ?? null,
        source_ingredient_id: (pendingInsert.source_ingredient_id as string | null) ?? null,
        created_by: String(pendingInsert.created_by),
        deleted_at: null,
      };
      dbShoppingItems.push(row);
      return { data: singleMode ? row : [row], error: null };
    }

    const matching = getRows().filter((r) => filters.every((fn) => fn(r)));

    if (pendingUpdate && table === 'shopping_items') {
      for (const r of matching) {
        Object.assign(r, pendingUpdate);
      }
      return { data: singleMode ? (matching[0] ?? null) : matching, error: null };
    }

    if (singleMode) {
      return { data: matching[0] ?? null, error: null };
    }
    return { data: matching, error: null };
  };

  const builder = {
    select: () => builder,
    insert: (payload: Record<string, unknown>) => {
      pendingInsert = payload;
      return builder;
    },
    update: (payload: Record<string, unknown>) => {
      pendingUpdate = payload;
      return builder;
    },
    delete: () => builder,
    eq: (col: string, val: unknown) => {
      filters.push((r) => r[col] === val);
      return builder;
    },
    is: (col: string, val: unknown) => {
      filters.push((r) => r[col] === val);
      return builder;
    },
    in: (col: string, vals: unknown[]) => {
      filters.push((r) => vals.includes(r[col]));
      return builder;
    },
    not: (col: string, op: string, val: unknown) => {
      if (op === 'is') filters.push((r) => r[col] !== val);
      return builder;
    },
    neq: (col: string, val: unknown) => {
      filters.push((r) => r[col] !== val);
      return builder;
    },
    order: () => builder,
    limit: () => builder,
    single: () => {
      singleMode = true;
      return execute();
    },
    maybeSingle: () => {
      singleMode = true;
      return execute();
    },
    then: <T>(onFulfilled: (value: unknown) => T) => execute().then(onFulfilled),
  };

  return builder;
}

vi.mock('./client', () => ({
  AUTH_STORAGE_KEY: 'test-auth-key',
  ExpoSecureStoreAdapter: {
    getItem: async () => mockReadStoredSession(),
    setItem: async () => {},
    removeItem: async () => {},
  },
  lastSecureReadFailed: () => false,
  freshChannel: () => ({ on: () => ({ subscribe: () => ({}) }) }),
  supabase: {
    from: (table: string) => makeQuery(table),
    rpc: async () => ({ data: [], error: null }),
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'u-alice' } } } }),
    },
    removeChannel: () => {},
  },
}));

import { addRecipeToShoppingList, deleteIngredient } from './recipes';
import { trustEmptyList, trustNullResult } from './session';

describe('fast-check security & workflow PBT (@vacationist/api)', () => {
  beforeEach(() => {
    dbShoppingItems = [];
    dbRecipes = new Map();
    nextId = 1;
    mockReadStoredSession.mockReset();
  });

  it('addRecipeToShoppingList never tags manual items or creates same-recipe duplicates', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.record({
            title: fc.constantFrom('Milk', 'Eggs', 'Flour'),
            qty: fc.integer({ min: 1, max: 5 }),
            unit: fc.constantFrom(null, 'g', 'l'),
          }),
          { minLength: 1, maxLength: 6 },
        ),
        fc.integer({ min: 1, max: 8 }),
        async (ingredients, targetServings) => {
          dbShoppingItems = [
            {
              id: 'manual-milk',
              shopping_list_id: 'list-1',
              title: 'Milk',
              quantity: 1,
              unit: 'l',
              position: 0,
              source_recipe_id: null,
              source_ingredient_id: null,
              created_by: 'u-alice',
              deleted_at: null,
            },
          ];
          dbRecipes = new Map([
            [
              'rec-1',
              {
                id: 'rec-1',
                servings: 2,
                recipe_ingredients: ingredients.map((ing, idx) => ({
                  id: `ing-${idx}`,
                  title: ing.title,
                  quantity: ing.qty,
                  unit: ing.unit,
                  sort_order: idx,
                })),
              },
            ],
          ]);

          await addRecipeToShoppingList('rec-1', 'list-1', targetServings);

          // Invariant 1: Manual item never acquires source_recipe_id.
          const manual = dbShoppingItems.find((i) => i.id === 'manual-milk')!;
          expect(manual.source_recipe_id).toBeNull();

          // Invariant 2: No duplicate active (title.toLowerCase(), unit ?? '') rows in list.
          const active = dbShoppingItems.filter((i) => i.deleted_at === null);
          const keys = active.map((i) => `${i.title.toLowerCase()}|${i.unit ?? ''}`);
          expect(new Set(keys).size).toBe(keys.length);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('trustEmptyList / trustNullResult never trust empty/null when session is expired or missing', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.boolean(),
        fc.integer({ min: -3600, max: 3600 }),
        fc.array(fc.string(), { minLength: 0, maxLength: 3 }),
        async (hasSession, deltaSec, rows) => {
          const expiresAt = Math.floor(Date.now() / 1000) + deltaSec;
          mockReadStoredSession.mockResolvedValue(
            hasSession
              ? JSON.stringify({
                  access_token: 'tok',
                  refresh_token: 'ref',
                  expires_at: expiresAt,
                  user: { id: 'u1' },
                })
              : null,
          );
          const sessionValid = hasSession && deltaSec > 1; // avoid boundary flake at 0

          if (rows.length > 0) {
            expect(await trustEmptyList(rows)).toEqual(rows);
          } else if (!hasSession || deltaSec < -1) {
            await expect(trustEmptyList([])).rejects.toThrow();
            await expect(trustNullResult(null)).rejects.toThrow();
          } else if (sessionValid) {
            expect(await trustEmptyList([])).toEqual([]);
            expect(await trustNullResult(null)).toBeNull();
          }
        },
      ),
      { numRuns: 120 },
    );
  });

  it('fc.scheduler exercises concurrent recipe ingredient operations safely', async () => {
    await fc.assert(
      fc.asyncProperty(fc.scheduler(), async (s) => {
        dbShoppingItems = [
          {
            id: 'manual-1',
            shopping_list_id: 'list-1',
            title: 'Sugar',
            quantity: 100,
            unit: 'g',
            position: 0,
            source_recipe_id: null,
            source_ingredient_id: null,
            created_by: 'u-alice',
            deleted_at: null,
          },
        ];
        dbRecipes.set('rec-a', {
          id: 'rec-a',
          servings: 4,
          recipe_ingredients: [
            { id: 'ing-s', title: 'Sugar', quantity: 50, unit: 'g', sort_order: 0 },
          ],
        });
        const p1 = s.schedule(Promise.resolve().then(() => addRecipeToShoppingList('rec-a', 'list-1', 4)));
        const p2 = s.schedule(Promise.resolve().then(() => deleteIngredient('ing-s')));
        await s.waitAll();
        await Promise.all([p1, p2]);

        const manual = dbShoppingItems.find((i) => i.id === 'manual-1')!;
        expect(manual.source_recipe_id).toBeNull();
        expect(manual.deleted_at).toBeNull();
      }),
      { numRuns: 20 },
    );
  });
});
