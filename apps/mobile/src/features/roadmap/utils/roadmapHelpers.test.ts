import { describe, it, expect } from 'vitest';
import {
  ROADMAP_DESCRIPTION_MAX_LENGTH,
  ROADMAP_TITLE_MAX_LENGTH,
  createRoadmapFeatureSchema,
  updateRoadmapFeatureSchema,
} from '@vacationist/types';
import type { RoadmapFeature } from '@vacationist/types';
import {
  buildRoadmapFeatureUrl,
  buildRoadmapShareText,
  compareVersionsAsc,
  compareVersionsDesc,
  computeHorizontalScrollState,
  computeNextHorizontalScrollOffset,
  extractTargetVersions,
  getAdjacentStatus,
  getLocalizedFeatureDescription,
  getLocalizedFeatureTitle,
  getOrCreateRoadmapVoterId,
  groupFeaturesByStatus,
  isValidUuid,
  normalizeTargetVersion,
  resetRoadmapVoterIdForTests,
} from './roadmapHelpers';

function makeFeature(overrides: Partial<RoadmapFeature>): RoadmapFeature {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    title: 'Sample feature',
    description: 'Sample description',
    title_de: null,
    description_de: null,
    status: 'idea',
    target_version: null,
    sort_order: 0,
    upvote_count: 0,
    created_at: '2026-12-19T10:00:00.000Z',
    updated_at: '2026-12-19T10:00:00.000Z',
    has_upvoted: false,
    ...overrides,
  };
}

describe('roadmapHelpers', () => {
  it('validates UUIDs accurately', () => {
    expect(isValidUuid('11111111-1111-4111-8111-111111111111')).toBe(true);
    expect(isValidUuid('  ABCDEF01-2345-4678-9ABC-DEF012345678  ')).toBe(true);
    expect(isValidUuid('invalid-id')).toBe(false);
    expect(isValidUuid('')).toBe(false);
  });

  it('builds shareable feature URLs and localized copy', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const url = buildRoadmapFeatureUrl(id);
    expect(url).toBe(`https://web.vacationist.app/roadmap/feature/${id}`);

    const deUpcoming = buildRoadmapShareText({ id, title: 'PDF Export', status: 'planned' }, 'de');
    expect(deUpcoming).toContain('demnächst bei Vacationist');
    expect(deUpcoming).toContain('PDF Export');
    expect(deUpcoming).toContain(url);

    const deShipped = buildRoadmapShareText({ id, title: 'PDF Export', status: 'shipped' }, 'de');
    expect(deShipped).toContain('gibt es jetzt bei Vacationist');

    const enUpcoming = buildRoadmapShareText({ id, title: 'PDF Export', status: 'idea' }, 'en');
    expect(enUpcoming).toContain('upcoming feature on the Vacationist roadmap');
    expect(enUpcoming).toContain(url);

    const enShipped = buildRoadmapShareText({ id, title: 'PDF Export', status: 'shipped' }, 'en');
    expect(enShipped).toContain('now live in Vacationist');
  });

  it('sorts target versions descending and ascending with numeric semver precedence', () => {
    const versions = ['1.43.1', '1.44.0', '1.43.10', '1.43.2'];
    expect([...versions].sort(compareVersionsDesc)).toEqual([
      '1.44.0',
      '1.43.10',
      '1.43.2',
      '1.43.1',
    ]);
    expect([...versions].sort(compareVersionsAsc)).toEqual([
      '1.43.1',
      '1.43.2',
      '1.43.10',
      '1.44.0',
    ]);
  });

  it('extracts unique trimmed target versions sorted ascending', () => {
    const list = [
      makeFeature({ id: '1', target_version: '1.43.1' }),
      makeFeature({ id: '2', target_version: ' 1.43.1 ' }),
      makeFeature({ id: '3', target_version: '1.44.0' }),
      makeFeature({ id: '4', target_version: null }),
    ];
    expect(extractTargetVersions(list)).toEqual(['1.43.1', '1.44.0']);
  });

  it('groups, filters by version and query, and sorts by sort_order then upvotes', () => {
    const list = [
      makeFeature({ id: 'a', title: 'Export PDF', status: 'planned', target_version: '1.43.1', sort_order: 2, upvote_count: 10 }),
      makeFeature({ id: 'b', title: 'Trip Calendar', status: 'planned', target_version: '1.43.1', sort_order: 1, upvote_count: 2 }),
      makeFeature({ id: 'c', title: 'Export CSV', status: 'planned', target_version: '1.44.0', sort_order: 0, upvote_count: 5 }),
      makeFeature({ id: 'd', title: 'Dark mode polish', status: 'shipped', target_version: '1.43.1', sort_order: 0, upvote_count: 1 }),
    ];

    const byVersion = groupFeaturesByStatus(list, { targetVersion: '1.43.1' });
    expect(byVersion.planned.map((f) => f.id)).toEqual(['b', 'a']);
    expect(byVersion.shipped.map((f) => f.id)).toEqual(['d']);
    expect(byVersion.idea).toEqual([]);

    const byQuery = groupFeaturesByStatus(list, { query: 'export' });
    expect(byQuery.planned.map((f) => f.id)).toEqual(['a', 'c']);
    expect(byQuery.shipped).toEqual([]);
  });

  it('sorts planned & in_progress by version ascending and shipped descending (null versions last)', () => {
    const list = [
      makeFeature({ id: 'p-null', status: 'planned', target_version: null, sort_order: 0, upvote_count: 99 }),
      makeFeature({ id: 'p-1432', status: 'planned', target_version: '1.43.2', sort_order: 1, upvote_count: 1 }),
      makeFeature({ id: 'p-1431-b', status: 'planned', target_version: '1.43.1', sort_order: 20, upvote_count: 5 }),
      makeFeature({ id: 'p-1431-a', status: 'planned', target_version: '1.43.1', sort_order: 10, upvote_count: 1 }),
      makeFeature({ id: 'p-14310', status: 'planned', target_version: '1.43.10', sort_order: 0, upvote_count: 1 }),
      makeFeature({ id: 'ip-null', status: 'in_progress', target_version: null, sort_order: 0 }),
      makeFeature({ id: 'ip-1440', status: 'in_progress', target_version: '1.44.0', sort_order: 0 }),
      makeFeature({ id: 'ip-1432', status: 'in_progress', target_version: '1.43.2', sort_order: 0 }),
      makeFeature({ id: 's-null', status: 'shipped', target_version: null, sort_order: 0 }),
      makeFeature({ id: 's-1421', status: 'shipped', target_version: '1.42.1', sort_order: 0 }),
      makeFeature({ id: 's-1430', status: 'shipped', target_version: '1.43.0', sort_order: 0 }),
    ];

    const grouped = groupFeaturesByStatus(list);
    expect(grouped.planned.map((f) => f.id)).toEqual([
      'p-1431-a',
      'p-1431-b',
      'p-1432',
      'p-14310',
      'p-null',
    ]);
    expect(grouped.in_progress.map((f) => f.id)).toEqual([
      'ip-1432',
      'ip-1440',
      'ip-null',
    ]);
    expect(grouped.shipped.map((f) => f.id)).toEqual([
      's-1430',
      's-1421',
      's-null',
    ]);
  });

  it('normalizes target versions by stripping leading v and deduplicates', () => {
    expect(normalizeTargetVersion(' v1.43.1 ')).toBe('1.43.1');
    expect(normalizeTargetVersion('V2.0.0')).toBe('2.0.0');
    expect(normalizeTargetVersion('   ')).toBeNull();
    expect(normalizeTargetVersion(null)).toBeNull();

    const list = [
      makeFeature({ id: '1', target_version: '1.43.1' }),
      makeFeature({ id: '2', target_version: 'v1.43.1' }),
      makeFeature({ id: '3', target_version: ' 1.44.0 ' }),
      makeFeature({ id: '4', target_version: null }),
    ];
    expect(extractTargetVersions(list)).toEqual(['1.43.1', '1.44.0']);

    const byPrefixedVersion = groupFeaturesByStatus(list, { targetVersion: 'v1.43.1' });
    expect(byPrefixedVersion.idea.map((f) => f.id)).toEqual(['1', '2']);

    const byQuery = groupFeaturesByStatus(list, { query: 'v1.44.0' });
    expect(byQuery.idea.map((f) => f.id)).toEqual(['3']);
  });

  it('returns a stable in-memory fallback voter ID when localStorage throws', () => {
    const origWindow = globalThis.window;
    const origLocal = globalThis.localStorage;
    resetRoadmapVoterIdForTests();
    Object.defineProperty(globalThis, 'window', { value: {}, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem() {
          throw new Error('SecurityError');
        },
        setItem() {
          throw new Error('SecurityError');
        },
      },
      configurable: true,
      writable: true,
    });
    try {
      const first = getOrCreateRoadmapVoterId();
      const second = getOrCreateRoadmapVoterId();
      expect(first).not.toBeNull();
      expect(isValidUuid(first!)).toBe(true);
      expect(second).toBe(first);
    } finally {
      resetRoadmapVoterIdForTests();
      Object.defineProperty(globalThis, 'window', { value: origWindow, configurable: true, writable: true });
      Object.defineProperty(globalThis, 'localStorage', { value: origLocal, configurable: true, writable: true });
    }
  });

  it('computes adjacent Kanban column transitions', () => {
    expect(getAdjacentStatus('idea', 'prev')).toBeNull();
    expect(getAdjacentStatus('idea', 'next')).toBe('planned');
    expect(getAdjacentStatus('planned', 'prev')).toBe('idea');
    expect(getAdjacentStatus('in_progress', 'next')).toBe('shipped');
    expect(getAdjacentStatus('shipped', 'next')).toBeNull();
  });

  it('localizes feature title and description with EN fallback', () => {
    const bilingual = makeFeature({
      title: 'No-Date Dream Drafts',
      description: 'Create a trip without dates.',
      title_de: 'Reise-Entwürfe ohne festes Datum',
      description_de: 'Lege eine Reise ganz ohne festes Datum an.',
    });
    expect(getLocalizedFeatureTitle(bilingual, 'de')).toBe('Reise-Entwürfe ohne festes Datum');
    expect(getLocalizedFeatureDescription(bilingual, 'de')).toBe('Lege eine Reise ganz ohne festes Datum an.');
    expect(getLocalizedFeatureTitle(bilingual, 'en')).toBe('No-Date Dream Drafts');
    expect(getLocalizedFeatureDescription(bilingual, 'en')).toBe('Create a trip without dates.');

    const missingDe = makeFeature({
      title: 'Fallback Title',
      description: 'Fallback Description',
      title_de: '   ',
      description_de: null,
    });
    expect(getLocalizedFeatureTitle(missingDe, 'de')).toBe('Fallback Title');
    expect(getLocalizedFeatureDescription(missingDe, 'de')).toBe('Fallback Description');
  });

  it('uses German title in German share messages when available and falls back to EN', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const url = buildRoadmapFeatureUrl(id);
    const withDe = buildRoadmapShareText(
      { id, title: 'No-Date Drafts', title_de: 'Entwürfe ohne Datum', status: 'planned' },
      'de',
    );
    expect(withDe).toContain('Entwürfe ohne Datum');
    expect(withDe).not.toContain('No-Date Drafts');
    expect(withDe).toContain(url);

    const withoutDe = buildRoadmapShareText(
      { id, title: 'No-Date Drafts', title_de: null, status: 'planned' },
      'de',
    );
    expect(withoutDe).toContain('No-Date Drafts');
  });

  it('searches across both EN and DE title and description fields', () => {
    const list = [
      makeFeature({
        id: '1',
        title: 'Ask My Friends',
        description: 'Hidden gems from outside your trip.',
        title_de: 'Freunde nach Geheimtipps fragen',
        description_de: 'Liebste Restaurants eintragen.',
      }),
      makeFeature({
        id: '2',
        title: 'Unrelated',
        description: 'Something else.',
        title_de: 'Etwas anderes',
        description_de: 'Nichts damit zu tun.',
      }),
    ];
    expect(groupFeaturesByStatus(list, { query: 'geheimtipps' }).idea.map((f) => f.id)).toEqual(['1']);
    expect(groupFeaturesByStatus(list, { query: 'restaurants' }).idea.map((f) => f.id)).toEqual(['1']);
    expect(groupFeaturesByStatus(list, { query: 'hidden gems' }).idea.map((f) => f.id)).toEqual(['1']);
  });

  it('normalizes and validates optional DE fields in roadmap schemas', () => {
    const normalized = createRoadmapFeatureSchema.parse({
      title: 'English Title',
      description: 'English description',
      title_de: '   ',
      description_de: '',
    });
    expect(normalized.title_de).toBeNull();
    expect(normalized.description_de).toBeNull();

    const collapsed = updateRoadmapFeatureSchema.parse({
      title_de: '  Zeile 1\n\nZeile   2  ',
      description_de: '  Absatz 1\nAbsatz 2  ',
    });
    expect(collapsed.title_de).toBe('Zeile 1 Zeile 2');
    expect(collapsed.description_de).toBe('Absatz 1\nAbsatz 2');

    const nullPass = updateRoadmapFeatureSchema.parse({
      title_de: null,
      description_de: null,
    });
    expect(nullPass.title_de).toBeNull();
    expect(nullPass.description_de).toBeNull();

    const tooLongTitle = createRoadmapFeatureSchema.safeParse({
      title: 'EN',
      description: 'EN desc',
      title_de: 'a'.repeat(ROADMAP_TITLE_MAX_LENGTH + 1),
    });
    expect(tooLongTitle.success).toBe(false);

    const tooLongDesc = createRoadmapFeatureSchema.safeParse({
      title: 'EN',
      description: 'EN desc',
      description_de: 'b'.repeat(ROADMAP_DESCRIPTION_MAX_LENGTH + 1),
    });
    expect(tooLongDesc.success).toBe(false);
  });

  it('computes horizontal scroll overflow button visibility accurately', () => {
    expect(computeHorizontalScrollState(0, 0, 500)).toEqual({
      canScrollLeft: false,
      canScrollRight: false,
    });
    expect(computeHorizontalScrollState(0, 800, 800)).toEqual({
      canScrollLeft: false,
      canScrollRight: false,
    });
    expect(computeHorizontalScrollState(0, 800, 802)).toEqual({
      canScrollLeft: false,
      canScrollRight: false,
    });
    expect(computeHorizontalScrollState(0, 600, 1200)).toEqual({
      canScrollLeft: false,
      canScrollRight: true,
    });
    expect(computeHorizontalScrollState(250, 600, 1200)).toEqual({
      canScrollLeft: true,
      canScrollRight: true,
    });
    expect(computeHorizontalScrollState(599, 600, 1200)).toEqual({
      canScrollLeft: true,
      canScrollRight: false,
    });
  });

  it('computes horizontal step scroll offsets and clamps to bounds', () => {
    // clientWidth = 600 -> step = max(180, round(390)) = 390; maxScroll = 600
    expect(computeNextHorizontalScrollOffset(0, 600, 1200, 'right')).toBe(390);
    expect(computeNextHorizontalScrollOffset(390, 600, 1200, 'right')).toBe(600);
    expect(computeNextHorizontalScrollOffset(500, 600, 1200, 'left')).toBe(110);
    expect(computeNextHorizontalScrollOffset(110, 600, 1200, 'left')).toBe(0);
    // Small viewport enforces minimum step of 180
    expect(computeNextHorizontalScrollOffset(0, 200, 600, 'right')).toBe(180);
    // No overflow clamps cleanly to 0
    expect(computeNextHorizontalScrollOffset(0, 800, 500, 'right')).toBe(0);
  });
});
