import { ROADMAP_STATUS } from '@vacationist/types';
import type { RoadmapFeature, RoadmapStatus, SupportedLocale } from '@vacationist/types';
import { safeLocalStorageGet, safeLocalStorageSet } from '../../../utils/webLocalStorage';

export const ROADMAP_BASE_URL = 'https://web.vacationist.app/roadmap';
export const ROADMAP_VOTER_STORAGE_KEY = 'roadmap_voter_id_v1';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value.trim());
}

function generateUuidV4(): string {
  const c = typeof globalThis !== 'undefined' ? (globalThis as { crypto?: { randomUUID?: () => string; getRandomValues?: (arr: Uint8Array) => Uint8Array } }).crypto : undefined;
  if (c && typeof c.randomUUID === 'function') {
    return c.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (c && typeof c.getRandomValues === 'function') {
    c.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

let sessionFallbackVoterId: string | null = null;

/** Test helper to clear the in-memory fallback voter UUID. */
export function resetRoadmapVoterIdForTests(): void {
  sessionFallbackVoterId = null;
}

/**
 * Returns a persistent anonymous UUID stored in browser localStorage for
 * signed-out upvoting. Falls back to a stable in-memory UUID when storage is
 * unavailable/blocked so renders never trigger an infinite refetch loop.
 * Returns null during SSR (when window is undefined).
 */
export function getOrCreateRoadmapVoterId(): string | null {
  if (typeof window === 'undefined') return null;
  const existing = safeLocalStorageGet(ROADMAP_VOTER_STORAGE_KEY);
  if (existing && isValidUuid(existing)) {
    const normalized = existing.toLowerCase();
    sessionFallbackVoterId = normalized;
    return normalized;
  }
  if (sessionFallbackVoterId) return sessionFallbackVoterId;
  const created = generateUuidV4().toLowerCase();
  sessionFallbackVoterId = created;
  safeLocalStorageSet(ROADMAP_VOTER_STORAGE_KEY, created);
  return created;
}

export function normalizeTargetVersion(version?: string | null): string | null {
  const cleaned = version?.trim().replace(/^v/i, '').trim() ?? '';
  return cleaned.length > 0 ? cleaned : null;
}

export function buildRoadmapFeatureUrl(featureId: string): string {
  return `${ROADMAP_BASE_URL}/feature/${featureId}`;
}

export function getLocalizedFeatureTitle(
  feature: Pick<RoadmapFeature, 'title'> & { title_de?: string | null },
  locale: SupportedLocale,
): string {
  if (locale === 'de') {
    const de = feature.title_de?.trim();
    if (de) return de;
  }
  return feature.title;
}

export function getLocalizedFeatureDescription(
  feature: Pick<RoadmapFeature, 'description'> & { description_de?: string | null },
  locale: SupportedLocale,
): string {
  if (locale === 'de') {
    const de = feature.description_de?.trim();
    if (de) return de;
  }
  return feature.description;
}

export function buildRoadmapShareText(
  feature: Pick<RoadmapFeature, 'id' | 'title' | 'status'> & { title_de?: string | null },
  locale: SupportedLocale,
): string {
  const url = buildRoadmapFeatureUrl(feature.id);
  const displayTitle = getLocalizedFeatureTitle(feature, locale);
  const isShipped = feature.status === 'shipped';
  if (locale === 'de') {
    return isShipped
      ? `Schau mal, dieses coole Feature gibt es jetzt bei Vacationist: "${displayTitle}" ${url}`
      : `Schau mal, was für ein cooles Feature demnächst bei Vacationist kommt: "${displayTitle}" ${url}`;
  }
  return isShipped
    ? `Check out this feature now live in Vacationist: "${displayTitle}" ${url}`
    : `Check out this upcoming feature on the Vacationist roadmap: "${displayTitle}" ${url}`;
}

/**
 * Descending semver-aware comparator for target_version badges (e.g. 1.44.0 > 1.43.10 > 1.43.1).
 * Non-numeric suffixes fall back to localeCompare descending.
 */
export function compareVersionsDesc(a: string, b: string): number {
  const parse = (v: string) =>
    v
      .replace(/^v/i, '')
      .split('.')
      .map((part) => (/^\d+$/.test(part) ? Number(part) : null));
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const na = pa[i];
    const nb = pb[i];
    if (na !== undefined && nb !== undefined && na !== null && nb !== null) {
      if (na !== nb) return nb - na;
    } else if (na !== undefined && nb === undefined) {
      return -1;
    } else if (na === undefined && nb !== undefined) {
      return 1;
    } else {
      return b.localeCompare(a);
    }
  }
  return b.localeCompare(a);
}

/**
 * Ascending semver-aware comparator for target_version badges (e.g. 1.43.1 < 1.43.10 < 1.44.0).
 */
export function compareVersionsAsc(a: string, b: string): number {
  return compareVersionsDesc(b, a);
}

function compareNullableVersions(
  a: string | null,
  b: string | null,
  direction: 'asc' | 'desc',
): number {
  const av = normalizeTargetVersion(a) ?? '';
  const bv = normalizeTargetVersion(b) ?? '';
  if (av && !bv) return -1;
  if (!av && bv) return 1;
  if (!av && !bv) return 0;
  return direction === 'asc' ? compareVersionsAsc(av, bv) : compareVersionsDesc(av, bv);
}

export function extractTargetVersions(features: Pick<RoadmapFeature, 'target_version'>[]): string[] {
  const seen = new Set<string>();
  for (const f of features) {
    const v = normalizeTargetVersion(f.target_version);
    if (v) seen.add(v);
  }
  return Array.from(seen).sort(compareVersionsAsc);
}

export function groupFeaturesByStatus(
  features: RoadmapFeature[],
  filter?: { targetVersion?: string | null; query?: string },
): Record<RoadmapStatus, RoadmapFeature[]> {
  const grouped: Record<RoadmapStatus, RoadmapFeature[]> = {
    idea: [],
    planned: [],
    in_progress: [],
    shipped: [],
  };
  const versionFilter = normalizeTargetVersion(filter?.targetVersion);
  const q = filter?.query?.trim().toLowerCase() || '';

  for (const f of features) {
    const normVer = normalizeTargetVersion(f.target_version);
    if (versionFilter && normVer !== versionFilter) continue;
    if (q) {
      const versionTokens = normVer ? `${normVer} v${normVer}` : '';
      const hay = `${f.title} ${f.description} ${f.title_de ?? ''} ${f.description_de ?? ''} ${versionTokens}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }
    const bucket = grouped[f.status];
    if (bucket) bucket.push(f);
  }

  for (const status of ROADMAP_STATUS) {
    grouped[status].sort((a, b) => {
      if (status === 'planned' || status === 'in_progress') {
        const verCmp = compareNullableVersions(a.target_version, b.target_version, 'asc');
        if (verCmp !== 0) return verCmp;
      } else if (status === 'shipped') {
        const verCmp = compareNullableVersions(a.target_version, b.target_version, 'desc');
        if (verCmp !== 0) return verCmp;
      }
      if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
      if (a.upvote_count !== b.upvote_count) return b.upvote_count - a.upvote_count;
      return b.created_at.localeCompare(a.created_at);
    });
  }

  return grouped;
}

export function getAdjacentStatus(
  status: RoadmapStatus,
  direction: 'prev' | 'next',
): RoadmapStatus | null {
  const idx = ROADMAP_STATUS.indexOf(status);
  if (idx < 0) return null;
  const nextIdx = direction === 'next' ? idx + 1 : idx - 1;
  return ROADMAP_STATUS[nextIdx] ?? null;
}

export function computeHorizontalScrollState(
  scrollLeft: number,
  clientWidth: number,
  scrollWidth: number,
  threshold = 2,
): { canScrollLeft: boolean; canScrollRight: boolean } {
  if (clientWidth <= 0 || scrollWidth <= clientWidth + threshold) {
    return { canScrollLeft: false, canScrollRight: false };
  }
  return {
    canScrollLeft: scrollLeft > threshold,
    canScrollRight: scrollLeft + clientWidth < scrollWidth - threshold,
  };
}

export function computeNextHorizontalScrollOffset(
  scrollLeft: number,
  clientWidth: number,
  scrollWidth: number,
  direction: 'left' | 'right',
): number {
  const maxScroll = Math.max(0, scrollWidth - clientWidth);
  const step = Math.max(180, Math.round(clientWidth * 0.65));
  if (direction === 'left') {
    return Math.max(0, scrollLeft - step);
  }
  return Math.min(maxScroll, scrollLeft + step);
}
