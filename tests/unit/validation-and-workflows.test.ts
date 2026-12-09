import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { checkRateLimit, getClientIdentifier } from '@/lib/ai/rate-limit';
import {
  clearAllDrishtiData,
  getDb,
  isQuotaExceededError,
} from '@/lib/storage/db';
import { blobToBase64, computeSha256Hex } from '@/lib/storage/image-processor';
import {
  authenticateDemoCredentials,
  clearTabSession,
  getTabSession,
  quickLoginForPortal,
} from '@/lib/storage/session';
import {
  broadcastDrishtiEvent,
  subscribeCrossTabEvents,
} from '@/lib/sync/cross-tab';
import {
  decodeAndValidateBase64Image,
  validateImageMagicBytes,
} from '@/lib/validation/image-validation';
import { validateTimestampNotUnreasonableFuture } from '@/lib/validation/schemas';
import { createNotificationIfUnique } from '@/lib/workflows/notifications';
import {
  assertValidStatusTransition,
  canTransitionStatus,
  generateDemoConfirmationCode,
  hasConflictingAcceptedClaim,
} from '@/lib/workflows/recovery-machine';
import type { ClaimRecord } from '@/types/drishti';

describe('Image validation, security guards & independent tab sessions', () => {
  it('validates genuine JPEG, PNG, and WebP magic bytes and rejects spoofed files', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 1, 2, 3, 4, 5, 6, 7]);
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1]);
    const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
    const fakeJpg = new TextEncoder().encode('Plain text disguised as JPEG');

    expect(validateImageMagicBytes(jpeg, 'image/jpeg').valid).toBe(true);
    expect(validateImageMagicBytes(png, 'image/png').valid).toBe(true);
    expect(validateImageMagicBytes(webp, 'image/webp').valid).toBe(true);
    expect(validateImageMagicBytes(fakeJpg, 'image/jpeg').valid).toBe(false);
    expect(validateImageMagicBytes(png, 'image/jpeg').valid).toBe(false);
  });

  it('enforces max payload bytes during base64 decode and rejects future timestamps', () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1, 2, 3]);
    const b64 = png.toString('base64');
    expect(decodeAndValidateBase64Image(b64, 'image/png', 1024).valid).toBe(true);
    expect(decodeAndValidateBase64Image(b64, 'image/png', 8).valid).toBe(false);

    const now = Date.parse('2026-12-09T10:00:00');
    expect(validateTimestampNotUnreasonableFuture('2026-12-10', '10:00', now).valid).toBe(false);
    expect(validateTimestampNotUnreasonableFuture('2026-12-08', '10:00', now).valid).toBe(true);
  });

  it('authenticates public demo accounts into tab-scoped SessionStorage', () => {
    clearTabSession();
    expect(getTabSession()).toBeNull();

    expect(authenticateDemoCredentials('user1', 'wrong', 'owner').ok).toBe(false);
    expect(authenticateDemoCredentials('user1', 'demo123', 'finder').ok).toBe(false);

    const auth1 = authenticateDemoCredentials('user1', 'demo123', 'owner');
    expect(auth1.ok).toBe(true);

    const session = quickLoginForPortal('finder');
    expect(session.portal).toBe('finder');
    expect(getTabSession()?.username).toBe('user2');

    clearTabSession();
    expect(getTabSession()).toBeNull();
  });

  it('enforces sliding-window rate limits and broadcasts cross-tab sync messages', () => {
    const key = `test-rate-${Date.now()}`;
    expect(checkRateLimit(key, 2, 60_000, 1000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 60_000, 2000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 60_000, 3000).allowed).toBe(false);

    const req = new Request('http://localhost/api/health', {
      headers: { 'x-vercel-forwarded-for': '203.0.113.9, 10.0.0.1' },
    });
    expect(getClientIdentifier(req)).toBe('203.0.113.9');

    const received: string[] = [];
    const unsub = subscribeCrossTabEvents((msg) => {
      if (msg) received.push(msg.type);
    });
    broadcastDrishtiEvent('MATCH_CREATED', 'm-1', 'Test match');
    unsub();
    expect(received).toContain('MATCH_CREATED');
  });
});

describe('Recovery state machine & DrishtiDB workflows', () => {
  beforeEach(async () => {
    await clearAllDrishtiData();
  });

  it('permits valid recovery transitions, generates 6-char codes, and blocks invalid transitions', () => {
    expect(canTransitionStatus('Claim Under Review', 'Claim Accepted')).toBe(true);
    expect(canTransitionStatus('Claim Accepted', 'Handover Ready')).toBe(true);
    expect(canTransitionStatus('Handover Ready', 'Awaiting Confirmation')).toBe(true);
    expect(canTransitionStatus('Awaiting Confirmation', 'Recovered')).toBe(true);

    expect(canTransitionStatus('Lost Reported', 'Recovered')).toBe(false);
    expect(() => assertValidStatusTransition('Lost Reported', 'Recovered')).toThrow();

    const code = generateDemoConfirmationCode();
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
  });

  it('detects conflicting accepted claims on the same report', () => {
    const existing: ClaimRecord = {
      id: 'claim-1',
      matchId: 'match-1',
      lostReportId: 'lost-1',
      foundReportId: 'found-1',
      claimantParticipantId: 'user1',
      status: 'Handover Ready',
      questions: [],
      requiresHumanReviewOnly: false,
      answers: [],
      assessment: null,
      attemptCount: 1,
      maxAttempts: 2,
      reviewerDecision: 'accepted',
      reviewerReason: 'Verified',
      createdAt: '',
      updatedAt: '',
    };
    const competing: ClaimRecord = {
      ...existing,
      id: 'claim-2',
      matchId: 'match-2',
      lostReportId: 'lost-2',
      status: 'Claim Under Review',
    };
    expect(hasConflictingAcceptedClaim([existing], competing)).toBe(true);
  });

  it('deduplicates notifications and hashes/encodes image bytes cleanly', async () => {
    const first = await createNotificationIfUnique({
      dedupeKey: 'unique-key-1',
      recipientPortal: 'owner',
      eventType: 'potential_match_identified',
      title: 'Match Alert',
      message: 'Test match',
      relatedId: 'm1',
    });
    const second = await createNotificationIfUnique({
      dedupeKey: 'unique-key-1',
      recipientPortal: 'owner',
      eventType: 'potential_match_identified',
      title: 'Match Alert',
      message: 'Test match',
      relatedId: 'm1',
    });

    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(await getDb().notifications.toArray()).toHaveLength(1);

    expect(isQuotaExceededError({ name: 'QuotaExceededError' })).toBe(true);
    const bytes = new Uint8Array([1, 2, 3, 4]).buffer;
    expect(await computeSha256Hex(bytes)).toHaveLength(64);
    expect(await blobToBase64(new Blob([bytes]))).toBe('AQIDBA==');
  });
});
