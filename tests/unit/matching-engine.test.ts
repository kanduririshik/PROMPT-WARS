import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MATCHING_CONFIG,
  haversineDistanceMeters,
  preFilterCandidate,
  rankMatches,
  scoreCandidatePair,
} from '@/lib/matching/engine';
import type { ReportRecord } from '@/types/drishti';

function makeLost(overrides: Partial<ReportRecord> = {}): ReportRecord {
  const now = new Date('2026-12-01T10:00:00.000Z').toISOString();
  return {
    id: 'lost-1',
    submissionKey: 'sub-lost-1',
    participantId: 'user1',
    portal: 'owner',
    type: 'lost',
    itemName: 'Wireless Earbuds Case',
    category: 'Electronics Accessories',
    description: 'Matte black wireless earbuds charging case with a small scratch on the right corner.',
    primaryColor: 'Black',
    brand: null,
    location: 'Campus Library',
    coordinates: null,
    occurredAt: now,
    distinctiveCharacteristics: ['scratch on right corner', 'matte finish'],
    privateOwnershipInfo: 'Initials R.K. inside lid',
    privateDistinguishingEvidence: null,
    suggestedHandoverLocation: null,
    handoverCoordinates: null,
    imageId: 'img-lost-1',
    imageHash: 'hash-lost-1',
    aiAnalysis: {
      item_detected: true,
      item_name: 'Earbud charging case',
      category: 'Electronics Accessories',
      brand: null,
      colors: ['black'],
      material: 'plastic',
      shape: 'rounded rectangular',
      distinctive_features: ['hinged lid seam', 'matte finish', 'scuff mark on front right corner'],
      visible_damage: ['scratch on right corner'],
      description: 'Matte black earbud charging case with scuff on right edge.',
      uncertainties: ['brand identity'],
      multiple_items_detected: false,
    },
    provenance: { aiDetectedFields: [], userCorrectedFields: [] },
    status: 'Searching',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeFound(overrides: Partial<ReportRecord> = {}): ReportRecord {
  const later = new Date('2026-12-01T12:00:00.000Z').toISOString();
  return {
    id: 'found-1',
    submissionKey: 'sub-found-1',
    participantId: 'user2',
    portal: 'finder',
    type: 'found',
    itemName: 'Black Earbuds Case',
    category: 'Electronics',
    description: 'Found matte black wireless earbuds charging case with scuff mark near front right seam.',
    primaryColor: 'Black',
    brand: null,
    location: 'Library Entrance',
    coordinates: null,
    occurredAt: later,
    distinctiveCharacteristics: ['scuff on front right seam', 'matte finish'],
    privateOwnershipInfo: null,
    privateDistinguishingEvidence: 'Initials R.K. written inside the top lid.',
    suggestedHandoverLocation: 'Library Help Desk',
    handoverCoordinates: null,
    imageId: 'img-found-1',
    imageHash: 'hash-found-1',
    aiAnalysis: {
      item_detected: true,
      item_name: 'Wireless earbuds charging case',
      category: 'Electronics',
      brand: null,
      colors: ['black'],
      material: 'plastic',
      shape: 'rounded rectangular',
      distinctive_features: ['hinged lid seam', 'matte finish', 'scuff on front right corner'],
      visible_damage: ['abrasion on right corner'],
      description: 'Black earbud charging case with visible corner scratch.',
      uncertainties: ['brand not visible'],
      multiple_items_detected: false,
    },
    provenance: { aiDetectedFields: [], userCorrectedFields: [] },
    status: 'Searching',
    createdAt: later,
    updatedAt: later,
    ...overrides,
  };
}

describe('Matching Detective Engine', () => {
  it('computes Haversine GPS distance accurately in meters', () => {
    const a = { latitude: 17.440081, longitude: 78.348915 };
    const b = { latitude: 17.440981, longitude: 78.348915 };
    const dist = haversineDistanceMeters(a, b);
    expect(dist).toBeGreaterThan(95);
    expect(dist).toBeLessThan(105);
  });

  it('uses Haversine proximity when both reports supply valid coordinates', () => {
    const lost = makeLost({
      coordinates: {
        latitude: 17.440081,
        longitude: 78.348915,
        accuracyMeters: 20,
        capturedAt: new Date().toISOString(),
      },
    });
    const found = makeFound({
      coordinates: {
        latitude: 17.440481,
        longitude: 78.348915,
        accuracyMeters: 25,
        capturedAt: new Date().toISOString(),
      },
    });

    const breakdown = scoreCandidatePair(lost, found);
    expect(breakdown.distance_meters).not.toBeNull();
    expect(breakdown.distance_meters!).toBeLessThan(100);
    expect(breakdown.location_score).toBe(96);
  });

  it('ranks a compatible item with direct Gemini comparison as strong_candidate', () => {
    const lost = makeLost();
    const found = makeFound();
    const breakdown = scoreCandidatePair(lost, found, {
      visual_compatibility: 0.9,
      same_item_type: true,
      similarities: ['Same matte black rounded case'],
      differences: [],
      distinctive_feature_matches: ['Right-corner scuff matches'],
      critical_contradictions: [],
      uncertainties: ['Brand unverified'],
      explanation: 'High visual compatibility.',
    });

    expect(breakdown.match_score).toBeGreaterThanOrEqual(80);
    expect(breakdown.evidence_coverage).toBe(1);
    expect(breakdown.classification).toBe('strong_candidate');
    expect(breakdown.direct_comparison_used).toBe(true);
  });

  it('rejects incompatible item categories in pre-filter', () => {
    const lost = makeLost({
      itemName: 'Blue Water Bottle',
      category: 'Drinkware',
      primaryColor: 'Blue',
    });
    const found = makeFound({
      itemName: 'Black Laptop Charger',
      category: 'Charger',
      primaryColor: 'Black',
    });

    expect(preFilterCandidate(lost, found).compatible).toBe(false);
    const breakdown = scoreCandidatePair(lost, found);
    expect(breakdown.match_score).toBe(0);
    expect(breakdown.classification).toBe('insufficient_match');
  });

  it('penalizes contradictory colors on same-category items', () => {
    const lost = makeLost({
      itemName: 'Red Water Bottle',
      category: 'Drinkware',
      primaryColor: 'Red',
      aiAnalysis: {
        item_detected: true,
        item_name: 'Water bottle',
        category: 'Drinkware',
        brand: null,
        colors: ['red'],
        material: 'metal',
        shape: 'cylinder',
        distinctive_features: [],
        visible_damage: [],
        description: 'Red water bottle',
        uncertainties: [],
        multiple_items_detected: false,
      },
    });
    const found = makeFound({
      itemName: 'Blue Water Bottle',
      category: 'Drinkware',
      primaryColor: 'Blue',
      aiAnalysis: {
        item_detected: true,
        item_name: 'Water bottle',
        category: 'Drinkware',
        brand: null,
        colors: ['blue'],
        material: 'metal',
        shape: 'cylinder',
        distinctive_features: [],
        visible_damage: [],
        description: 'Blue water bottle',
        uncertainties: [],
        multiple_items_detected: false,
      },
    });

    const breakdown = scoreCandidatePair(lost, found);
    expect(breakdown.contradictions.some((c) => c.toLowerCase().includes('color'))).toBe(true);
    expect(breakdown.classification).toBe('insufficient_match');
  });

  it('treats visually identical mass-produced items without distinguishing evidence honestly', () => {
    const lost = makeLost({
      itemName: 'Plain Black Wallet',
      category: 'Wallet',
      description: 'Plain black leather wallet lost near campus cafeteria.',
      distinctiveCharacteristics: [],
      aiAnalysis: {
        item_detected: true,
        item_name: 'Black wallet',
        category: 'Wallet',
        brand: null,
        colors: ['black'],
        material: 'leather',
        shape: 'rectangular',
        distinctive_features: [],
        visible_damage: [],
        description: 'Plain black wallet',
        uncertainties: ['no unique identifiers visible'],
        multiple_items_detected: false,
      },
    });
    const found = makeFound({
      itemName: 'Plain Black Wallet',
      category: 'Wallet',
      description: 'Plain black leather wallet found near cafeteria.',
      distinctiveCharacteristics: [],
      aiAnalysis: {
        item_detected: true,
        item_name: 'Black wallet',
        category: 'Wallet',
        brand: null,
        colors: ['black'],
        material: 'leather',
        shape: 'rectangular',
        distinctive_features: [],
        visible_damage: [],
        description: 'Plain black wallet',
        uncertainties: ['no unique identifiers visible'],
        multiple_items_detected: false,
      },
    });

    const breakdown = scoreCandidatePair(lost, found);
    expect(breakdown.classification).not.toBe('strong_candidate');
    expect(
      breakdown.uncertainties.some((u) => u.toLowerCase().includes('distinctive marks'))
    ).toBe(true);
  });

  it('renormalizes weights and reports missing image evidence when images are absent', () => {
    const lost = makeLost({
      itemName: 'Blue Notebook',
      category: 'Books & Stationery',
      primaryColor: 'Blue',
      description: 'Blue spiral notebook with torn back cover.',
      distinctiveCharacteristics: ['torn back cover'],
      imageId: null,
      imageHash: null,
      aiAnalysis: null,
    });
    const found = makeFound({
      itemName: 'Blue Notebook',
      category: 'Books & Stationery',
      primaryColor: 'Blue',
      description: 'Blue spiral notebook with damaged back cover.',
      distinctiveCharacteristics: ['damaged back cover'],
      imageId: null,
      imageHash: null,
      aiAnalysis: null,
    });

    const breakdown = scoreCandidatePair(lost, found, null, DEFAULT_MATCHING_CONFIG);
    expect(breakdown.visual_score).toBeNull();
    expect(breakdown.evidence_coverage).toBe(0.6);
    expect(
      breakdown.uncertainties.some((u) => u.toLowerCase().includes('missing image'))
    ).toBe(true);
    expect(breakdown.classification).toBe('possible_candidate');
  });

  it('ranks candidates descending by match_score and evidence_coverage', () => {
    const ranked = rankMatches([
      {
        id: 'a',
        breakdown: {
          match_score: 72,
          visual_score: 70,
          description_score: 75,
          location_score: 70,
          timestamp_score: 75,
          distance_meters: null,
          evidence_coverage: 1,
          similarities: [],
          contradictions: [],
          uncertainties: [],
          explanation: '',
          classification: 'possible_candidate',
        },
      },
      {
        id: 'b',
        breakdown: {
          match_score: 88,
          visual_score: 90,
          description_score: 85,
          location_score: 90,
          timestamp_score: 88,
          distance_meters: 40,
          evidence_coverage: 1,
          similarities: [],
          contradictions: [],
          uncertainties: [],
          explanation: '',
          classification: 'strong_candidate',
        },
      },
    ]);
    expect(ranked[0]?.id).toBe('b');
    expect(ranked[1]?.id).toBe('a');
  });
});
