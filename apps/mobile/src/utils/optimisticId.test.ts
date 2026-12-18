import { describe, it, expect, vi } from 'vitest';

// optimisticId imports expo-crypto, which cannot load in the node test env.
vi.mock('expo-crypto', () => ({ randomUUID: () => 'mock-uuid' }));

import { createClientId, createOptimisticId, isQueryableId } from './optimisticId';

describe('isQueryableId', () => {
  it('returns false for empty string, null, and undefined', () => {
    expect(isQueryableId('')).toBe(false);
    expect(isQueryableId(null)).toBe(false);
    expect(isQueryableId(undefined)).toBe(false);
  });

  it('returns false for optimistic IDs', () => {
    expect(isQueryableId(createOptimisticId())).toBe(false);
    expect(isQueryableId('__optimistic-550e8400-e29b-41d4-a716-446655440000')).toBe(false);
  });

  it('returns true for real UUIDs and client-minted IDs', () => {
    expect(isQueryableId('550e8400-e29b-41d4-a716-446655440000')).toBe(true);
    expect(isQueryableId(createClientId())).toBe(true);
  });
});
