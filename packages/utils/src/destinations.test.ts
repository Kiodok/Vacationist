import { describe, it, expect } from 'vitest';
import {
  DESTINATIONS,
  countryCodeToFlag,
  formatDestinationLabel,
  slugifyDestination,
  searchDestinations,
} from './destinations';

describe('destinations catalog', () => {
  it('has unique slugs and valid ISO alpha-2 country codes for every entry', () => {
    const slugs = new Set<string>();
    for (const item of DESTINATIONS) {
      expect(item.slug.length).toBeGreaterThan(0);
      expect(item.slug.length).toBeLessThanOrEqual(120);
      expect(slugs.has(item.slug)).toBe(false);
      slugs.add(item.slug);
      expect(item.countryCode).toMatch(/^[A-Z]{2}$/);
    }
  });

  it('includes barcelona-es used by create-example-trip', () => {
    const barcelona = DESTINATIONS.find((d) => d.slug === 'barcelona-es');
    expect(barcelona).toBeDefined();
    expect(barcelona?.countryCode).toBe('ES');
    expect(formatDestinationLabel(barcelona!, 'en')).toBe('Barcelona, Spain');
    expect(formatDestinationLabel(barcelona!, 'de')).toBe('Barcelona, Spanien');
  });

  it('formats countries without redundant subtitles', () => {
    const switzerland = DESTINATIONS.find((d) => d.slug === 'switzerland');
    expect(switzerland).toBeDefined();
    expect(formatDestinationLabel(switzerland!, 'en')).toBe('Switzerland');
    expect(formatDestinationLabel(switzerland!, 'de')).toBe('Schweiz');
  });

  it('returns curated popular destinations when query is empty', () => {
    const results = searchDestinations('   ', 'en');
    expect(results.length).toBe(25);
    expect(results.some((r) => r.type === 'city')).toBe(true);
    expect(results.some((r) => r.type === 'region')).toBe(true);
    expect(results.some((r) => r.type === 'country')).toBe(true);
  });

  it('matches diacritic and umlaut variations in both languages', () => {
    expect(searchDestinations('München', 'de')[0]?.slug).toBe('munich-de');
    expect(searchDestinations('Munchen', 'de')[0]?.slug).toBe('munich-de');
    expect(searchDestinations('Munich', 'en')[0]?.slug).toBe('munich-de');
    expect(searchDestinations('Munich', 'de')[0]?.slug).toBe('munich-de');
    expect(searchDestinations('Zurich', 'de')[0]?.slug).toBe('zurich-ch');
    expect(searchDestinations('Osterreich', 'de')[0]?.slug).toBe('austria');
  });

  it('converts ISO country codes to flag emojis and ignores invalid values', () => {
    expect(countryCodeToFlag('CH')).toBe('🇨🇭');
    expect(countryCodeToFlag('DE')).toBe('🇩🇪');
    expect(countryCodeToFlag('ES')).toBe('🇪🇸');
    expect(countryCodeToFlag(null)).toBe('');
    expect(countryCodeToFlag('ch')).toBe('');
    expect(countryCodeToFlag('SWITZERLAND')).toBe('');
  });

  it('slugifies custom destination names with umlauts cleanly', () => {
    expect(slugifyDestination('Zürichsee, Schweiz')).toBe('zurichsee-schweiz');
    expect(slugifyDestination('  Großer Garten / München  ')).toBe('grosser-garten-munchen');
  });
});
