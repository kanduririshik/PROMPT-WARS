import { performance } from 'node:perf_hooks';
import {
  DEFAULT_MATCHING_CONFIG,
  preFilterCandidate,
  rankMatches,
  scoreCandidatePair,
} from '@/lib/matching/engine';
import type { MatchRecord, ReportRecord } from '@/types/drishti';

function generateSyntheticFoundReports(count: number): ReportRecord[] {
  const categories = ['Audio', 'Drinkware', 'Wallets', 'Keys', 'Eyewear', 'Books & Stationery'];
  const colors = ['Black', 'Blue', 'Silver', 'Brown', 'Red', 'White'];
  const baseMs = Date.parse('2026-12-09T09:00:00.000Z');

  const items: ReportRecord[] = [];
  for (let i = 0; i < count; i++) {
    const cat = categories[i % categories.length]!;
    const color = colors[i % colors.length]!;
    items.push({
      id: `bench-found-${i}`,
      submissionKey: `sub-found-${i}`,
      participantId: 'user2',
      portal: 'finder',
      type: 'found',
      itemName: i === 0 ? 'Matte Black Earbuds Charging Case' : `${color} Sample Item ${i}`,
      category: i === 0 ? 'Electronics Accessories' : cat,
      description:
        i === 0
          ? 'Matte black wireless earbuds charging case with scuff mark on front right corner.'
          : `${color} ${cat} personal belonging number ${i} found on campus.`,
      primaryColor: i === 0 ? 'Black' : color,
      brand: null,
      location: i % 3 === 0 ? 'Campus Library' : 'Student Cafeteria',
      coordinates: {
        latitude: 17.501 + (i % 20) * 0.0005,
        longitude: 78.891 + (i % 20) * 0.0005,
        accuracyMeters: 15,
        capturedAt: new Date(baseMs).toISOString(),
      },
      occurredAt: new Date(baseMs + (i % 10) * 600_000).toISOString(),
      distinctiveCharacteristics: i === 0 ? ['scuff mark on corner'] : [],
      privateOwnershipInfo: null,
      privateDistinguishingEvidence: 'Initials R.K.',
      suggestedHandoverLocation: 'Security Desk',
      handoverCoordinates: null,
      imageId: null,
      imageHash: null,
      aiAnalysis: null,
      provenance: { aiDetectedFields: [], userCorrectedFields: [] },
      status: i % 10 === 9 ? 'Recovered' : 'Searching',
      matchLockKey: null,
      createdAt: new Date(baseMs).toISOString(),
      updatedAt: new Date(baseMs).toISOString(),
    });
  }
  return items;
}

function benchmarkScale(reportCount: number) {
  const triggerLost: ReportRecord = {
    id: 'bench-lost-target',
    submissionKey: 'sub-lost-target',
    participantId: 'user1',
    portal: 'owner',
    type: 'lost',
    itemName: 'Matte Black Earbuds Charging Case',
    category: 'Electronics Accessories',
    description: 'Black wireless earbuds charging case with right corner scuff mark.',
    primaryColor: 'Black',
    brand: null,
    location: 'Campus Library',
    coordinates: {
      latitude: 17.501,
      longitude: 78.891,
      accuracyMeters: 12,
      capturedAt: '2026-12-09T09:00:00.000Z',
    },
    occurredAt: '2026-12-09T09:00:00.000Z',
    distinctiveCharacteristics: ['scuff mark'],
    privateOwnershipInfo: null,
    privateDistinguishingEvidence: null,
    suggestedHandoverLocation: null,
    handoverCoordinates: null,
    imageId: null,
    imageHash: null,
    aiAnalysis: null,
    provenance: { aiDetectedFields: [], userCorrectedFields: [] },
    status: 'Searching',
    matchLockKey: null,
    createdAt: '2026-12-09T09:00:00.000Z',
    updatedAt: '2026-12-09T09:00:00.000Z',
  };

  const candidates = generateSyntheticFoundReports(reportCount);
  const startMs = performance.now();

  let preFilteredPassed = 0;
  const createdMatches: MatchRecord[] = [];
  for (const found of candidates) {
    if (!preFilterCandidate(triggerLost, found).compatible) continue;
    preFilteredPassed++;
    const breakdown = scoreCandidatePair(
      triggerLost,
      found,
      null,
      DEFAULT_MATCHING_CONFIG
    );
    if (breakdown.classification !== 'insufficient_match') {
      createdMatches.push({
        id: `m-${found.id}`,
        lostReportId: triggerLost.id,
        foundReportId: found.id,
        status: 'active',
        breakdown,
        createdAt: found.createdAt,
        updatedAt: found.updatedAt,
      });
    }
  }
  const ranked = rankMatches(createdMatches);
  const elapsedMs = Number((performance.now() - startMs).toFixed(3));

  return {
    reportCount,
    preFilteredPassed,
    matchesFound: ranked.length,
    elapsedMs,
  };
}

const results = [benchmarkScale(10), benchmarkScale(100), benchmarkScale(1000)];
console.log(JSON.stringify({ benchmark: results }, null, 2));
