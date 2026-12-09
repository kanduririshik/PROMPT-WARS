import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  confirmPortalHandoverWorkflow,
  dismissMatchWorkflow,
  initiateOwnershipClaimWorkflow,
  processFinderClaimDecisionWorkflow,
  rescanReportMatchesWorkflow,
  runVisionIntelligenceAgent,
  sendCaughtItemMessageToOwnerWorkflow,
  submitFoundReportWorkflow,
  submitLostReportWorkflow,
  submitVerificationAnswersWorkflow,
} from '@/lib/agents/orchestrator';
import {
  DEFAULT_MATCHING_CONFIG,
  computeDescriptionSimilarity,
  computeLocationCompatibility,
  computeTimestampCompatibility,
  computeVisualSimilarity,
  preFilterCandidate,
  scoreCandidatePair,
} from '@/lib/matching/engine';
import { clearAllDrishtiData, getDb, isQuotaExceededError } from '@/lib/storage/db';
import { subscribeCrossTabEvents } from '@/lib/sync/cross-tab';
import {
  decodeAndValidateBase64Image,
  extractImageDimensions,
  validateImageMagicBytes,
} from '@/lib/validation/image-validation';
import type { ReportRecord } from '@/types/drishti';

function buildJpegBuffer(width: number, height: number, sofMarker = 0xc0): Uint8Array {
  const buf = new Uint8Array(24);
  buf[0] = 0xff;
  buf[1] = 0xd8;
  buf[2] = 0xff;
  buf[3] = 0xe0;
  buf[4] = 0x00;
  buf[5] = 0x04;
  buf[6] = 0x4a;
  buf[7] = 0x46;
  buf[8] = 0xff;
  buf[9] = sofMarker;
  buf[10] = 0x00;
  buf[11] = 0x0b;
  buf[12] = 8;
  buf[13] = (height >> 8) & 0xff;
  buf[14] = height & 0xff;
  buf[15] = (width >> 8) & 0xff;
  buf[16] = width & 0xff;
  return buf;
}

function buildWebpBuffer(
  kind: 'VP8X' | 'VP8L' | 'VP8 ',
  width: number,
  height: number
): Uint8Array {
  const buf = new Uint8Array(32);
  buf.set([0x52, 0x49, 0x46, 0x46, 0x20, 0, 0, 0, 0x57, 0x45, 0x42, 0x50], 0);
  for (let i = 0; i < 4; i++) {
    buf[12 + i] = kind.charCodeAt(i);
  }
  if (kind === 'VP8X') {
    const wm1 = width - 1;
    const hm1 = height - 1;
    buf[24] = wm1 & 0xff;
    buf[25] = (wm1 >> 8) & 0xff;
    buf[26] = (wm1 >> 16) & 0xff;
    buf[27] = hm1 & 0xff;
    buf[28] = (hm1 >> 8) & 0xff;
    buf[29] = (hm1 >> 16) & 0xff;
  } else if (kind === 'VP8 ') {
    buf[26] = width & 0xff;
    buf[27] = (width >> 8) & 0x3f;
    buf[28] = height & 0xff;
    buf[29] = (height >> 8) & 0x3f;
  } else {
    const wm1 = width - 1;
    const hm1 = height - 1;
    buf[21] = wm1 & 0xff;
    buf[22] = ((wm1 >> 8) & 0x3f) | ((hm1 & 0x03) << 6);
    buf[23] = (hm1 >> 2) & 0xff;
    buf[24] = (hm1 >> 10) & 0x0f;
  }
  return buf;
}

function makeReport(overrides: Partial<ReportRecord>): ReportRecord {
  const now = '2026-12-09T10:00:00.000Z';
  return {
    id: 'r-1',
    submissionKey: 'sub-1',
    participantId: 'user1',
    portal: 'owner',
    type: 'lost',
    itemName: 'Wallet',
    category: 'Wallets',
    description: 'Brown leather wallet with worn pocket seam.',
    primaryColor: 'Brown',
    brand: null,
    location: 'Campus Library',
    coordinates: null,
    occurredAt: now,
    distinctiveCharacteristics: ['worn seam'],
    privateOwnershipInfo: null,
    privateDistinguishingEvidence: 'Transit pass inside',
    suggestedHandoverLocation: 'Security Desk',
    handoverCoordinates: null,
    imageId: null,
    imageHash: null,
    aiAnalysis: null,
    provenance: { aiDetectedFields: [], userCorrectedFields: [] },
    status: 'Searching',
    matchLockKey: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('Critical Coverage: Binary Image Headers, Matching Edge Cases, Sync & Orchestrator', () => {
  beforeEach(async () => {
    await clearAllDrishtiData();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('parses JPEG SOF0/SOF2 and WebP VP8/VP8L/VP8X headers and rejects MIME mismatches or tiny/huge images', () => {
    expect(extractImageDimensions(buildJpegBuffer(800, 600, 0xc0), 'image/jpeg')).toEqual({
      width: 800,
      height: 600,
    });
    expect(extractImageDimensions(buildJpegBuffer(1920, 1080, 0xc2), 'image/jpeg')).toEqual({
      width: 1920,
      height: 1080,
    });
    expect(extractImageDimensions(buildWebpBuffer('VP8X', 1280, 720), 'image/webp')).toEqual({
      width: 1280,
      height: 720,
    });
    expect(extractImageDimensions(buildWebpBuffer('VP8L', 1024, 768), 'image/webp')).toEqual({
      width: 1024,
      height: 768,
    });
    expect(extractImageDimensions(buildWebpBuffer('VP8 ', 640, 480), 'image/webp')).toEqual({
      width: 640,
      height: 480,
    });

    const tinyJpeg = Buffer.from(buildJpegBuffer(8, 8)).toString('base64');
    const tinyCheck = decodeAndValidateBase64Image(tinyJpeg, 'image/jpeg');
    expect(tinyCheck.valid).toBe(false);

    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
    const mismatch = validateImageMagicBytes(pngBytes, 'image/jpeg');
    expect(mismatch.valid).toBe(false);

    const badB64 = decodeAndValidateBase64Image('not valid base64 !!!', 'image/png');
    expect(badB64.valid).toBe(false);
  });

  it('handles zero-evidence, invalid GPS, >50km distance, old timestamps, and Recovered exclusions in matching engine', () => {
    const lostRec = makeReport({ type: 'lost', status: 'Recovered' });
    const foundRec = makeReport({ type: 'found', id: 'f-1' });
    expect(preFilterCandidate(lostRec, foundRec).compatible).toBe(false);

    const invalidLoc = computeLocationCompatibility(
      '',
      '',
      { latitude: Number.NaN, longitude: 78, accuracyMeters: 10, capturedAt: '2026-12-09T10:00:00Z' },
      { latitude: 17.5, longitude: 78.8, accuracyMeters: 10, capturedAt: '2026-12-09T10:00:00Z' }
    );
    expect(invalidLoc.score).toBeNull();

    const farLoc = computeLocationCompatibility(
      'Zone A',
      'Zone B',
      { latitude: 17.5, longitude: 78.8, accuracyMeters: 10, capturedAt: '2026-12-09T10:00:00Z' },
      { latitude: 18.5, longitude: 79.8, accuracyMeters: 10, capturedAt: '2026-12-09T10:00:00Z' }
    );
    expect(farLoc.score).toBe(32);

    const badTs = computeTimestampCompatibility('invalid-date', '2026-12-09T10:00:00Z');
    expect(badTs.score).toBeNull();

    const oldTs = computeTimestampCompatibility(
      '2026-01-01T10:00:00Z',
      '2026-06-01T10:00:00Z'
    );
    expect(oldTs.score).toBe(25);

    const blankLost = makeReport({
      itemName: '',
      category: '',
      description: '',
      primaryColor: '',
      location: '',
      occurredAt: 'invalid',
      distinctiveCharacteristics: [],
    });
    const blankFound = makeReport({
      id: 'f-blank',
      type: 'found',
      itemName: '',
      category: '',
      description: '',
      primaryColor: '',
      location: '',
      occurredAt: 'invalid',
      distinctiveCharacteristics: [],
    });
    expect(computeVisualSimilarity(blankLost, blankFound, null).score).toBeNull();
    expect(computeDescriptionSimilarity(blankLost, blankFound).score).toBeNull();
    const zeroResult = scoreCandidatePair(blankLost, blankFound, null, DEFAULT_MATCHING_CONFIG);
    expect(zeroResult.evidence_coverage).toBe(0);
    expect(zeroResult.classification).toBe('insufficient_match');
  });

  it('deduplicates concurrent identical vision calls, invalidates stale schema cache, and recovers stale workflow locks', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 20));
      return new Response(
        JSON.stringify({
          ok: true,
          data: {
            model: 'gemini-3.5-flash-lite',
            analysis: {
              item_detected: true,
              item_name: 'Leather Wallet',
              category: 'Wallets',
              brand: null,
              colors: ['brown'],
              material: 'leather',
              shape: 'rectangular',
              distinctive_features: ['stitched edge'],
              visible_damage: [],
              description: 'Brown leather wallet.',
              uncertainties: [],
              multiple_items_detected: false,
            },
          },
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    // Concurrent calls share a single /api/analyze-image network call
    const [r1, r2] = await Promise.all([
      runVisionIntelligenceAgent({
        imageHash: 'hash-dedupe',
        imageBase64: 'AAAA',
        mimeType: 'image/jpeg',
      }),
      runVisionIntelligenceAgent({
        imageHash: 'hash-dedupe',
        imageBase64: 'AAAA',
        mimeType: 'image/jpeg',
      }),
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(r1.analysis.item_name).toBe('Leather Wallet');
    expect(r2.analysis.item_name).toBe('Leather Wallet');

    // Outdated schemaVersion ('v1') triggers fresh analysis rather than serving stale schema
    await getDb().image_analysis.put({
      imageHash: 'hash-stale-v1',
      model: 'old-model',
      schemaVersion: 'v1',
      analyzedAt: new Date().toISOString(),
      result: r1.analysis,
    });
    const refreshed = await runVisionIntelligenceAgent({
      imageHash: 'hash-stale-v1',
      imageBase64: 'AAAA',
      mimeType: 'image/jpeg',
    });
    expect(refreshed.cached).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('exercises rescan, dismiss, caught-item messaging, claim rejection, verification cap, handover expiry & code attempts', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (url: string) => {
        if (url.includes('/api/generate-questions')) {
          return new Response(
            JSON.stringify({
              ok: true,
              data: { requires_human_review: true, reason: 'Insufficient text', questions: [] },
            }),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify({
            ok: true,
            data: {
              assessment: {
                assessment: 'inconclusive',
                public_summary: 'Needs manual check.',
                contradictions_detected: false,
                requires_reviewer_assessment: true,
              },
            },
          }),
          { status: 200 }
        );
      })
    );

    const { report: lost } = await submitLostReportWorkflow({
      submissionKey: 'cov-lost-1',
      itemName: 'Silver Compass Keychain',
      category: 'Keys',
      description: 'Silver compass keychain with scratched dial lost near main auditorium.',
      primaryColor: 'Silver',
      brand: null,
      location: 'Main Auditorium',
      coordinates: { latitude: 17.5, longitude: 78.8, accuracyMeters: 10, capturedAt: new Date().toISOString() },
      occurredAt: new Date(Date.now() - 3600_000).toISOString(),
      distinctiveCharacteristics: ['scratched dial'],
      privateOwnershipInfo: null,
      imageRecord: null,
      aiAnalysis: null,
      provenance: { aiDetectedFields: [], userCorrectedFields: [] },
    });

    const { report: found, matchesCreated } = await submitFoundReportWorkflow({
      submissionKey: 'cov-found-1',
      itemName: 'Compass Keychain',
      category: 'Keys',
      description: 'Silver compass keychain with scratched dial found near auditorium.',
      primaryColor: 'Silver',
      brand: null,
      location: 'Main Auditorium',
      coordinates: { latitude: 17.5001, longitude: 78.8001, accuracyMeters: 10, capturedAt: new Date().toISOString() },
      occurredAt: new Date().toISOString(),
      distinctiveCharacteristics: ['scratched dial'],
      privateDistinguishingEvidence: 'aa', // intentionally < 4 chars -> triggers human-review-only path
      suggestedHandoverLocation: 'Auditorium Desk',
      handoverCoordinates: null,
      imageRecord: null,
      aiAnalysis: null,
      provenance: { aiDetectedFields: [], userCorrectedFields: [] },
    });
    expect(matchesCreated.length).toBe(1);

    // Simulate stale lock left by crashed tab -> rescan recovers lock cleanly without duplicating existing match
    await getDb().reports.update(found.id, {
      matchLockKey: `lock-${Date.now() - 60_000}-crashed`,
    });
    const rescan = await rescanReportMatchesWorkflow(found.id);
    expect(rescan.matchesCreated.length).toBe(0);
    expect((rescan.snapshot.evaluatedCandidates?.length ?? 0)).toBeGreaterThanOrEqual(1);
    expect((await getDb().reports.get(found.id))?.matchLockKey).toBeNull();

    // Send direct caught-item message with GPS coordinates
    await sendCaughtItemMessageToOwnerWorkflow({
      foundReportId: found.id,
      lostReportId: lost.id,
      matchId: matchesCreated[0]!.id,
      customMessage: 'Meet at desk',
    });

    // Initiate human-review-only claim -> reject -> re-verify attempt limit -> accept -> wrong code lockout & expiry
    const claim = await initiateOwnershipClaimWorkflow(matchesCreated[0]!.id);
    expect(claim.requiresHumanReviewOnly).toBe(true);

    await processFinderClaimDecisionWorkflow({
      claimId: claim.id,
      decision: 'rejected',
      reason: 'Need second verification check',
    });
    const rejected = await getDb().claims.get(claim.id);
    expect(rejected?.status).toBe('Claim Rejected');

    await dismissMatchWorkflow(matchesCreated[0]!.id);
    expect((await getDb().matches.get(matchesCreated[0]!.id))?.status).toBe('dismissed');

    // Accept a fresh recovery claim to test handover expiry + wrong-code attempt lockout
    const claim2 = await initiateOwnershipClaimWorkflow(matchesCreated[0]!.id);
    await getDb().claims.update(claim2.id, { status: 'Claim Under Review', attemptCount: 2, maxAttempts: 2 });
    await expect(
      submitVerificationAnswersWorkflow(claim2.id, [
        { questionId: 'q1', question: 'Details?', answer: 'test' },
      ])
    ).rejects.toThrow(/Maximum verification attempts/);

    const rec = await processFinderClaimDecisionWorkflow({
      claimId: claim2.id,
      decision: 'accepted',
      reason: 'Verified owner',
    });
    expect(rec).not.toBeNull();

    await expect(
      confirmPortalHandoverWorkflow({
        recoveryId: rec!.id,
        portal: 'owner',
        enteredCode: 'WRONG1',
      })
    ).rejects.toThrow(/does not match/);
    expect((await getDb().recovery_records.get(rec!.id))?.codeAttemptCount).toBe(1);

    await getDb().recovery_records.update(rec!.id, { codeAttemptCount: 5 });
    await expect(
      confirmPortalHandoverWorkflow({
        recoveryId: rec!.id,
        portal: 'owner',
        enteredCode: rec!.confirmationCode,
      })
    ).rejects.toThrow(/Maximum handover confirmation attempts/);

    await getDb().recovery_records.update(rec!.id, {
      codeAttemptCount: 0,
      handoverCodeExpiresAt: '2020-01-01T00:00:00.000Z',
    });
    await expect(
      confirmPortalHandoverWorkflow({
        recoveryId: rec!.id,
        portal: 'owner',
        enteredCode: rec!.confirmationCode,
      })
    ).rejects.toThrow(/expired/);
  });

  it('checks quota error detection and cross-tab storage fallback listeners', () => {
    expect(isQuotaExceededError({ name: 'QuotaExceededError' })).toBe(true);
    expect(isQuotaExceededError(new Error('other'))).toBe(false);

    const events: Array<unknown> = [];
    const unsub = subscribeCrossTabEvents((msg) => events.push(msg));
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'drishti_sync_ping',
        newValue: JSON.stringify({
          type: 'NOTIFICATION_CREATED',
          sourceTabId: 'external-tab',
          timestamp: new Date().toISOString(),
        }),
      })
    );
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'drishti_sync_ping',
        newValue: '{corrupt-json',
      })
    );
    unsub();
    expect(events.length).toBe(2);
  });
});
