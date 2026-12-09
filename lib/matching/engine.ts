import type {
  DirectImageComparisonResult,
  GeoCoordinates,
  MatchClassification,
  MatchScoreBreakdown,
  ReportRecord,
} from '@/types/drishti';
import {
  areCategoriesCompatible,
  normalizeBrand,
  normalizeCategory,
  normalizeColor,
  normalizeLocation,
  tokenizeWithSynonyms,
} from './normalizer';

export interface MatchingConfig {
  weights: {
    visual: number;
    description: number;
    location: number;
    timestamp: number;
  };
  thresholds: {
    strongCandidateMinimum: number;
    possibleCandidateMinimum: number;
    minimumEvidenceCoverageForNotification: number;
    minimumEvidenceCoverageForStrongCandidate: number;
  };
}

export const DEFAULT_MATCHING_CONFIG: MatchingConfig = {
  weights: {
    visual: 0.4,
    description: 0.3,
    location: 0.15,
    timestamp: 0.15,
  },
  thresholds: {
    strongCandidateMinimum: 80,
    possibleCandidateMinimum: 60,
    minimumEvidenceCoverageForNotification: 0.6,
    minimumEvidenceCoverageForStrongCandidate: 0.75,
  },
};

export interface PreFilterResult {
  compatible: boolean;
  reason?: string;
}

/**
 * Calculates great-circle Haversine distance in meters between two valid GPS coordinates.
 */
export function haversineDistanceMeters(
  a: Pick<GeoCoordinates, 'latitude' | 'longitude'>,
  b: Pick<GeoCoordinates, 'latitude' | 'longitude'>
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6_371_000;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return R * c;
}

function computeTokenSetsOverlap(
  tokensA: string[],
  tokensB: string[]
): { intersection: number; sizeA: number; sizeB: number } {
  if (tokensA.length === 0 || tokensB.length === 0) {
    return { intersection: 0, sizeA: tokensA.length, sizeB: tokensB.length };
  }
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let intersection = 0;
  for (const t of setA) {
    if (setB.has(t)) intersection++;
  }
  return { intersection, sizeA: setA.size, sizeB: setB.size };
}

function jaccardSimilarity(tokensA: string[], tokensB: string[]): number {
  const { intersection, sizeA, sizeB } = computeTokenSetsOverlap(tokensA, tokensB);
  const union = sizeA + sizeB - intersection;
  return union === 0 ? 0 : intersection / union;
}

function overlapCoefficient(tokensA: string[], tokensB: string[]): number {
  const { intersection, sizeA, sizeB } = computeTokenSetsOverlap(tokensA, tokensB);
  const minSize = Math.min(sizeA, sizeB);
  return minSize === 0 ? 0 : intersection / minSize;
}

export function preFilterCandidate(
  lost: ReportRecord,
  found: ReportRecord
): PreFilterResult {
  if (lost.status === 'Recovered' || lost.status === 'Closed') {
    return { compatible: false, reason: 'Lost report is already closed or recovered.' };
  }
  if (found.status === 'Recovered' || found.status === 'Closed') {
    return { compatible: false, reason: 'Found report is already closed or recovered.' };
  }

  const lostCat = normalizeCategory(lost.category, lost.itemName);
  const foundCat = normalizeCategory(found.category, found.itemName);

  if (!areCategoriesCompatible(lostCat, foundCat)) {
    return {
      compatible: false,
      reason: `Incompatible item categories (${lost.category} vs ${found.category}).`,
    };
  }

  const lostBrand = normalizeBrand(lost.brand ?? lost.aiAnalysis?.brand);
  const foundBrand = normalizeBrand(found.brand ?? found.aiAnalysis?.brand);
  if (lostBrand && foundBrand && lostBrand !== foundBrand) {
    return {
      compatible: false,
      reason: `Conflicting known brands (${lostBrand} vs ${foundBrand}).`,
    };
  }

  const lostMs = Date.parse(lost.occurredAt);
  const foundMs = Date.parse(found.occurredAt);
  if (!Number.isNaN(lostMs) && !Number.isNaN(foundMs)) {
    const diffHours = (foundMs - lostMs) / (1000 * 60 * 60);
    if (diffHours < -24) {
      return {
        compatible: false,
        reason: 'Found timestamp is more than 24 hours earlier than the lost last-seen timestamp.',
      };
    }
  }

  return { compatible: true };
}

export function computeVisualSimilarity(
  lost: ReportRecord,
  found: ReportRecord,
  directComparison?: DirectImageComparisonResult | null
): {
  score: number | null;
  similarities: string[];
  contradictions: string[];
  uncertainties: string[];
  contradictionPenalty: number;
} {
  const similarities: string[] = [];
  const contradictions: string[] = [];
  const uncertainties: string[] = [];
  let contradictionPenalty = 0;

  const hasLostImageOrVision = Boolean(lost.imageId || lost.aiAnalysis);
  const hasFoundImageOrVision = Boolean(found.imageId || found.aiAnalysis);

  const lostColors = Array.from(
    new Set(
      [lost.primaryColor, ...(lost.aiAnalysis?.colors ?? [])]
        .map(normalizeColor)
        .filter(Boolean)
    )
  );
  const foundColors = Array.from(
    new Set(
      [found.primaryColor, ...(found.aiAnalysis?.colors ?? [])]
        .map(normalizeColor)
        .filter(Boolean)
    )
  );

  let colorScore = 50;
  if (lostColors.length > 0 && foundColors.length > 0) {
    const sharedColors = lostColors.filter((c) => foundColors.includes(c));
    if (sharedColors.length > 0) {
      colorScore = 95;
      similarities.push(`Compatible primary color (${sharedColors.join(', ')}).`);
    } else {
      colorScore = 10;
      contradictionPenalty += 28;
      contradictions.push(
        `Conflicting primary colors (${lostColors.join('/')} vs ${foundColors.join('/')}).`
      );
    }
  } else {
    uncertainties.push('Color information is incomplete for one or both reports.');
  }

  if (!hasLostImageOrVision && !hasFoundImageOrVision) {
    uncertainties.push('Missing image evidence: neither report includes an item photograph.');
    return {
      score: null,
      similarities,
      contradictions,
      uncertainties,
      contradictionPenalty,
    };
  }

  if (!hasLostImageOrVision || !hasFoundImageOrVision) {
    uncertainties.push('Only one report includes a photograph; visual cross-check is partial.');
  }

  const lostCat = normalizeCategory(lost.category, lost.itemName);
  const foundCat = normalizeCategory(found.category, found.itemName);
  const categoryScore =
    lostCat === foundCat ? 90 : areCategoriesCompatible(lostCat, foundCat) ? 72 : 15;
  if (lostCat === foundCat) {
    similarities.push(`Matching item category (${lost.category}).`);
  }

  let attributePoints = 0;
  let attributeTotal = 0;

  if (lost.aiAnalysis?.material && found.aiAnalysis?.material) {
    attributeTotal += 1;
    if (
      tokenizeWithSynonyms(lost.aiAnalysis.material).some((t) =>
        tokenizeWithSynonyms(found.aiAnalysis!.material!).includes(t)
      )
    ) {
      attributePoints += 1;
      similarities.push(`Compatible material (${lost.aiAnalysis.material}).`);
    } else {
      contradictions.push(
        `Different observed materials (${lost.aiAnalysis.material} vs ${found.aiAnalysis.material}).`
      );
      contradictionPenalty += 10;
    }
  }

  if (lost.aiAnalysis?.shape && found.aiAnalysis?.shape) {
    attributeTotal += 1;
    const shapeSim = overlapCoefficient(
      tokenizeWithSynonyms(lost.aiAnalysis.shape),
      tokenizeWithSynonyms(found.aiAnalysis.shape)
    );
    attributePoints += shapeSim;
    if (shapeSim >= 0.5) {
      similarities.push(`Compatible shape (${lost.aiAnalysis.shape}).`);
    }
  }

  const lostVisualTokens = tokenizeWithSynonyms(
    [
      lost.aiAnalysis?.item_name ?? lost.itemName,
      ...(lost.aiAnalysis?.distinctive_features ?? []),
      ...(lost.aiAnalysis?.visible_damage ?? []),
      ...lost.distinctiveCharacteristics,
    ].join(' ')
  );
  const foundVisualTokens = tokenizeWithSynonyms(
    [
      found.aiAnalysis?.item_name ?? found.itemName,
      ...(found.aiAnalysis?.distinctive_features ?? []),
      ...(found.aiAnalysis?.visible_damage ?? []),
      ...found.distinctiveCharacteristics,
    ].join(' ')
  );

  const featureOverlap = Math.round(
    (0.6 * overlapCoefficient(lostVisualTokens, foundVisualTokens) +
      0.4 * jaccardSimilarity(lostVisualTokens, foundVisualTokens)) *
      100
  );

  const attributeScore =
    attributeTotal > 0 ? Math.round((attributePoints / attributeTotal) * 100) : categoryScore;

  let structuredVisualScore = Math.round(
    0.35 * categoryScore + 0.35 * colorScore + 0.15 * attributeScore + 0.15 * featureOverlap
  );

  if (directComparison) {
    const directScore100 = Math.round(
      Math.max(0, Math.min(1, directComparison.visual_compatibility)) * 100
    );
    similarities.push(...directComparison.similarities.slice(0, 3));
    similarities.push(...directComparison.distinctive_feature_matches.slice(0, 2));

    if (!directComparison.same_item_type) {
      contradictionPenalty += 30;
      contradictions.push('Direct Gemini comparison concluded the photographs show different item types.');
    }
    if (directComparison.critical_contradictions.length > 0) {
      contradictionPenalty += 22;
      contradictions.push(...directComparison.critical_contradictions.slice(0, 2));
    } else if (directComparison.differences.length > 0 && directScore100 < 45) {
      contradictionPenalty += 12;
      contradictions.push(...directComparison.differences.slice(0, 2));
    }
    uncertainties.push(...directComparison.uncertainties.slice(0, 2));

    structuredVisualScore = Math.round(
      0.4 * structuredVisualScore + 0.6 * directScore100
    );
  } else if (hasLostImageOrVision && hasFoundImageOrVision) {
    uncertainties.push('Direct side-by-side Gemini photo comparison was not executed for this candidate.');
  }

  return {
    score: Math.max(0, Math.min(100, structuredVisualScore)),
    similarities,
    contradictions,
    uncertainties,
    contradictionPenalty,
  };
}

export function computeDescriptionSimilarity(
  lost: ReportRecord,
  found: ReportRecord
): {
  score: number | null;
  similarities: string[];
  contradictions: string[];
} {
  const lostText = [
    lost.itemName,
    lost.category,
    lost.primaryColor,
    lost.brand ?? '',
    lost.description,
    ...lost.distinctiveCharacteristics,
  ].join(' ');
  const foundText = [
    found.itemName,
    found.category,
    found.primaryColor,
    found.brand ?? '',
    found.description,
    ...found.distinctiveCharacteristics,
  ].join(' ');

  const lostTokens = tokenizeWithSynonyms(lostText);
  const foundTokens = tokenizeWithSynonyms(foundText);

  if (lostTokens.length === 0 || foundTokens.length === 0) {
    return { score: null, similarities: [], contradictions: [] };
  }

  const jaccard = jaccardSimilarity(lostTokens, foundTokens);
  const overlap = overlapCoefficient(lostTokens, foundTokens);
  const rawScore = Math.round((0.5 * jaccard + 0.5 * overlap) * 100);

  const shared = lostTokens.filter((t) => foundTokens.includes(t));
  const similarities: string[] = [];
  if (shared.length > 0) {
    similarities.push(`Shared descriptive terms: ${shared.slice(0, 6).join(', ')}.`);
  }

  return {
    score: Math.max(0, Math.min(100, rawScore)),
    similarities,
    contradictions: [],
  };
}

function isValidGpsCoords(
  c: GeoCoordinates | null | undefined
): c is GeoCoordinates {
  return Boolean(
    c &&
      Number.isFinite(c.latitude) &&
      Number.isFinite(c.longitude) &&
      Math.abs(c.latitude) <= 90 &&
      Math.abs(c.longitude) <= 180
  );
}

export function computeLocationCompatibility(
  lostLocation: string,
  foundLocation: string,
  lostCoords?: GeoCoordinates | null,
  foundCoords?: GeoCoordinates | null
): {
  score: number | null;
  distanceMeters: number | null;
  similarities: string[];
  uncertainties: string[];
} {
  // Use Haversine distance when BOTH reports provide valid finite GPS coordinates
  if (isValidGpsCoords(lostCoords) && isValidGpsCoords(foundCoords)) {
    const distanceMeters = Math.round(haversineDistanceMeters(lostCoords, foundCoords));
    const combinedAccuracy = Math.round(
      (lostCoords.accuracyMeters || 0) + (foundCoords.accuracyMeters || 0)
    );
    const effectiveRadius = Math.max(120, combinedAccuracy);

    const formattedDist =
      distanceMeters < 1000
        ? `${distanceMeters} m`
        : `${(distanceMeters / 1000).toFixed(2)} km`;

    if (distanceMeters <= effectiveRadius) {
      return {
        score: 96,
        distanceMeters,
        similarities: [
          `Coordinates are ~${formattedDist} apart (within combined GPS accuracy ±${combinedAccuracy} m).`,
        ],
        uncertainties: [
          'Geographic proximity alone does not prove two reports refer to the same physical object.',
        ],
      };
    }

    if (distanceMeters <= 400) {
      return {
        score: 86,
        distanceMeters,
        similarities: [`Locations are ~${formattedDist} apart by GPS coordinates.`],
        uncertainties: [],
      };
    }

    if (distanceMeters <= 1200) {
      return {
        score: 68,
        distanceMeters,
        similarities: [`Locations are ~${formattedDist} apart across campus.`],
        uncertainties: [],
      };
    }

    return {
      score: 32,
      distanceMeters,
      similarities: [],
      uncertainties: [
        `Reported coordinates are ~${formattedDist} apart; item may have been transported.`,
      ],
    };
  }

  const a = normalizeLocation(lostLocation);
  const b = normalizeLocation(foundLocation);

  if (!a.normalized || !b.normalized) {
    return {
      score: null,
      distanceMeters: null,
      similarities: [],
      uncertainties: ['Location information is missing for one or both reports.'],
    };
  }

  if (a.normalized === b.normalized) {
    return {
      score: 100,
      distanceMeters: null,
      similarities: [`Exact campus location match (${lostLocation}).`],
      uncertainties: [],
    };
  }

  if (a.normalized.includes(b.normalized) || b.normalized.includes(a.normalized)) {
    return {
      score: 90,
      distanceMeters: null,
      similarities: [`Closely related campus locations (${lostLocation} / ${foundLocation}).`],
      uncertainties: [],
    };
  }

  if (a.zone && b.zone && a.zone === b.zone) {
    return {
      score: 78,
      distanceMeters: null,
      similarities: [
        `Both locations belong to the same campus zone (${a.zone.replace('_', ' ')}): ${lostLocation} and ${foundLocation}.`,
      ],
      uncertainties: [],
    };
  }

  const tokenOverlap = overlapCoefficient(a.tokens, b.tokens);
  if (tokenOverlap >= 0.5) {
    return {
      score: 72,
      distanceMeters: null,
      similarities: [`Locations share key terms (${lostLocation} / ${foundLocation}).`],
      uncertainties: [],
    };
  }

  return {
    score: 35,
    distanceMeters: null,
    similarities: [],
    uncertainties: [
      `Different reported locations (${lostLocation} vs ${foundLocation}); item may have been moved.`,
    ],
  };
}

export function computeTimestampCompatibility(
  lostIso: string,
  foundIso: string
): {
  score: number | null;
  similarities: string[];
  contradictions: string[];
  uncertainties: string[];
} {
  const lostMs = Date.parse(lostIso);
  const foundMs = Date.parse(foundIso);

  if (Number.isNaN(lostMs) || Number.isNaN(foundMs)) {
    return {
      score: null,
      similarities: [],
      contradictions: [],
      uncertainties: ['Timestamp unavailable or invalid for comparison.'],
    };
  }

  const diffHours = (foundMs - lostMs) / (1000 * 60 * 60);

  if (diffHours < -24) {
    return {
      score: 0,
      similarities: [],
      contradictions: ['Found timestamp is significantly earlier than the reported lost time.'],
      uncertainties: [],
    };
  }

  if (diffHours < 0) {
    return {
      score: 65,
      similarities: [],
      contradictions: [],
      uncertainties: [
        `Found time is slightly before reported last-seen time (${Math.abs(Math.round(diffHours))}h difference, possibly approximate estimation).`,
      ],
    };
  }

  if (diffHours <= 24) {
    return {
      score: 98,
      similarities: ['Found within 24 hours after the lost report timestamp.'],
      contradictions: [],
      uncertainties: [],
    };
  }

  if (diffHours <= 72) {
    return {
      score: 86,
      similarities: ['Found within 3 days after the lost report timestamp.'],
      contradictions: [],
      uncertainties: [],
    };
  }

  if (diffHours <= 24 * 14) {
    return {
      score: 70,
      similarities: ['Found within 2 weeks after the lost report timestamp.'],
      contradictions: [],
      uncertainties: [],
    };
  }

  if (diffHours <= 24 * 60) {
    return {
      score: 50,
      similarities: [],
      contradictions: [],
      uncertainties: ['More than 2 weeks elapsed between lost and found timestamps.'],
    };
  }

  return {
    score: 25,
    similarities: [],
    contradictions: [],
    uncertainties: ['Over 60 days elapsed between lost and found timestamps.'],
  };
}

export function scoreCandidatePair(
  lost: ReportRecord,
  found: ReportRecord,
  directComparison?: DirectImageComparisonResult | null,
  config: MatchingConfig = DEFAULT_MATCHING_CONFIG
): MatchScoreBreakdown {
  const pre = preFilterCandidate(lost, found);
  if (!pre.compatible) {
    return {
      match_score: 0,
      visual_score: null,
      description_score: null,
      location_score: null,
      timestamp_score: null,
      distance_meters: null,
      evidence_coverage: 0,
      similarities: [],
      contradictions: [pre.reason ?? 'Candidate rejected during pre-filtering.'],
      uncertainties: [],
      explanation: pre.reason ?? 'Incompatible candidate.',
      classification: 'insufficient_match',
      direct_comparison_used: false,
    };
  }

  const visual = computeVisualSimilarity(lost, found, directComparison);
  const desc = computeDescriptionSimilarity(lost, found);
  const loc = computeLocationCompatibility(
    lost.location,
    found.location,
    lost.coordinates,
    found.coordinates
  );
  const time = computeTimestampCompatibility(lost.occurredAt, found.occurredAt);

  const signals: Array<{ score: number | null; weight: number }> = [
    { score: visual.score, weight: config.weights.visual },
    { score: desc.score, weight: config.weights.description },
    { score: loc.score, weight: config.weights.location },
    { score: time.score, weight: config.weights.timestamp },
  ];

  const totalConfiguredWeight =
    config.weights.visual +
    config.weights.description +
    config.weights.location +
    config.weights.timestamp;

  let availableWeight = 0;
  let weightedSum = 0;

  for (const sig of signals) {
    if (sig.score !== null) {
      availableWeight += sig.weight;
      weightedSum += sig.score * sig.weight;
    }
  }

  const evidenceCoverage =
    totalConfiguredWeight > 0
      ? Number((availableWeight / totalConfiguredWeight).toFixed(2))
      : 0;

  const baseScore = availableWeight > 0 ? weightedSum / availableWeight : 0;
  const finalScore = Math.max(
    0,
    Math.min(100, Math.round(baseScore - visual.contradictionPenalty))
  );

  const similarities = Array.from(
    new Set([
      ...visual.similarities,
      ...desc.similarities,
      ...loc.similarities,
      ...time.similarities,
    ])
  );
  const contradictions = Array.from(
    new Set([
      ...visual.contradictions,
      ...desc.contradictions,
      ...time.contradictions,
    ])
  );
  const uncertainties = Array.from(
    new Set([
      ...visual.uncertainties,
      ...loc.uncertainties,
      ...time.uncertainties,
    ])
  );

  const hasDistinguishingEvidence =
    lost.distinctiveCharacteristics.length > 0 ||
    found.distinctiveCharacteristics.length > 0 ||
    (lost.aiAnalysis?.distinctive_features.length ?? 0) > 0 ||
    (found.aiAnalysis?.distinctive_features.length ?? 0) > 0 ||
    (lost.aiAnalysis?.visible_damage.length ?? 0) > 0 ||
    (found.aiAnalysis?.visible_damage.length ?? 0) > 0;

  if (!hasDistinguishingEvidence) {
    uncertainties.push(
      'Neither report specifies distinctive marks or damage; visual similarity alone does not prove identical physical ownership.'
    );
  }

  let classification: MatchClassification = 'insufficient_match';
  const hasCriticalContradiction = contradictions.length > 0 && visual.contradictionPenalty >= 20;

  if (
    !hasCriticalContradiction &&
    finalScore >= config.thresholds.strongCandidateMinimum &&
    evidenceCoverage >= config.thresholds.minimumEvidenceCoverageForStrongCandidate &&
    hasDistinguishingEvidence
  ) {
    classification = 'strong_candidate';
  } else if (
    !hasCriticalContradiction &&
    finalScore >= config.thresholds.possibleCandidateMinimum
  ) {
    classification = 'possible_candidate';
  }

  const explanationParts: string[] = [];
  if (classification === 'strong_candidate') {
    explanationParts.push(
      `Strong candidate (${finalScore}%) supported by multi-signal evidence across ${Math.round(evidenceCoverage * 100)}% of weighted criteria.`
    );
  } else if (classification === 'possible_candidate') {
    explanationParts.push(
      `Possible candidate (${finalScore}%) requiring ownership verification before handover.`
    );
  } else {
    explanationParts.push(
      `Insufficient match (${finalScore}%) due to low evidence or contradictory attributes.`
    );
  }
  if (contradictions.length > 0) {
    explanationParts.push(`Contradictions noted: ${contradictions[0]}`);
  } else if (similarities.length > 0) {
    explanationParts.push(similarities[0]!);
  }

  return {
    match_score: finalScore,
    visual_score: visual.score,
    description_score: desc.score,
    location_score: loc.score,
    timestamp_score: time.score,
    distance_meters: loc.distanceMeters,
    evidence_coverage: evidenceCoverage,
    similarities,
    contradictions,
    uncertainties,
    explanation: explanationParts.join(' '),
    classification,
    direct_comparison_used: Boolean(directComparison),
  };
}

export function rankMatches<T extends { breakdown: MatchScoreBreakdown }>(candidates: T[]): T[] {
  return [...candidates].sort((a, b) => {
    if (b.breakdown.match_score !== a.breakdown.match_score) {
      return b.breakdown.match_score - a.breakdown.match_score;
    }
    return b.breakdown.evidence_coverage - a.breakdown.evidence_coverage;
  });
}
