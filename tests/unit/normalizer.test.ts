import { describe, expect, it } from 'vitest';
import {
  areCategoriesCompatible,
  normalizeBrand,
  normalizeCategory,
  normalizeColor,
  normalizeLocation,
  tokenizeWithSynonyms,
} from '@/lib/matching/normalizer';

describe('Matching normalizers', () => {
  it('normalizes synonymous categories into canonical groups', () => {
    expect(normalizeCategory('Wireless earbuds')).toBe('audio_electronics');
    expect(normalizeCategory('Earbud charging case')).toBe('audio_electronics');
    expect(normalizeCategory('Water bottle')).toBe('drinkware');
    expect(normalizeCategory('Laptop charger')).toBe('charger_cable');
    expect(normalizeCategory('Unknown Custom Item', 'Custom Drone')).toBe('unknown custom item');
  });

  it('determines category compatibility accurately', () => {
    expect(areCategoriesCompatible('audio_electronics', 'electronics')).toBe(true);
    expect(areCategoriesCompatible('drinkware', 'charger_cable')).toBe(false);
    expect(areCategoriesCompatible('wallet_cardholder', 'identity_card')).toBe(true);
    expect(areCategoriesCompatible('bags', 'eyewear')).toBe(false);
  });

  it('normalizes color shades and ignores unknown placeholders', () => {
    expect(normalizeColor('Matte Black')).toBe('black');
    expect(normalizeColor('Navy Blue')).toBe('blue');
    expect(normalizeColor('Crimson')).toBe('red');
    expect(normalizeColor('Silver')).toBe('gray');
    expect(normalizeColor('Unknown')).toBe('');
  });

  it('normalizes brands and treats generic/unknown as null', () => {
    expect(normalizeBrand('Unknown')).toBeNull();
    expect(normalizeBrand('Unbranded')).toBeNull();
    expect(normalizeBrand('  Sony  ')).toBe('sony');
  });

  it('expands synonyms in description tokenization', () => {
    const tokensA = tokenizeWithSynonyms('Black wireless earbuds with scuff on lid');
    const tokensB = tokenizeWithSynonyms('Bluetooth earbud case with scratch on lid');
    expect(tokensA).toContain('earbuds');
    expect(tokensA).toContain('scratch');
    expect(tokensB).toContain('earbuds');
    expect(tokensB).toContain('scratch');
  });

  it('identifies campus location zones without inventing coordinates', () => {
    const lib1 = normalizeLocation('Campus Library 2nd Floor');
    const lib2 = normalizeLocation('Library Entrance');
    const gym = normalizeLocation('Main Sports Complex');
    expect(lib1.zone).toBe('library');
    expect(lib2.zone).toBe('library');
    expect(gym.zone).toBe('sports_complex');
  });
});
