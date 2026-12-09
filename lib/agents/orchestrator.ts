import {
  DEFAULT_MATCHING_CONFIG,
  preFilterCandidate,
  rankMatches,
  scoreCandidatePair,
} from '@/lib/matching/engine';
import { PROMPT_SCHEMA_VERSION } from '@/lib/ai/gemini-client';
import {
  getDb,
  getPortalParticipantId,
  isQuotaExceededError,
  isStaleUnconfiguredAgentEvent,
} from '@/lib/storage/db';
import { blobToBase64 } from '@/lib/storage/image-processor';
import { broadcastDrishtiEvent } from '@/lib/sync/cross-tab';
import { createNotificationIfUnique } from '@/lib/workflows/notifications';
import {
  assertValidStatusTransition,
  buildSafeHandoverInstructions,
  computeHandoverCodeExpiryIso,
  generateDemoConfirmationCode,
  hasConflictingAcceptedClaim,
  isHandoverCodeExpired,
  MAX_HANDOVER_CODE_ATTEMPTS,
} from '@/lib/workflows/recovery-machine';
import type {
  AgentEventRecord,
  AgentExecutionStatus,
  AgentIdentifier,
  ClaimRecord,
  DetectiveStepState,
  DirectImageComparisonResult,
  EvaluatedCandidateSummary,
  GeminiVisionResult,
  GeoCoordinates,
  LiveDetectiveSnapshot,
  MatchRecord,
  OwnershipAssessmentResult,
  PortalType,
  ProductComparisonVerdict,
  RecoveryRecord,
  ReportFieldProvenance,
  ReportRecord,
  StoredImageRecord,
  VerificationAnswer,
  VerificationQuestion,
} from '@/types/drishti';

const MAX_DIRECT_IMAGE_COMPARISONS_PER_SUBMISSION = 3;
const STALE_WORKFLOW_LOCK_MS = 45_000;

const inFlightVisionRequests = new Map<
  string,
  Promise<{ analysis: GeminiVisionResult; cached: boolean; model: string }>
>();

const AGENT_META: Record<
  AgentIdentifier,
  {
    name: string;
    purpose: string;
    poweredBy: 'Google Gemini API' | 'Deterministic Workflow' | 'Hybrid Gemini + Deterministic';
  }
> = {
  vision_agent: {
    name: 'Vision Intelligence Agent',
    purpose: 'Analyze uploaded item photographs and extract structured observable attributes.',
    poweredBy: 'Google Gemini API',
  },
  context_agent: {
    name: 'Context Intelligence Agent',
    purpose: 'Analyze item descriptions, campus location names, Haversine GPS distance, and timestamps.',
    poweredBy: 'Deterministic Workflow',
  },
  matching_agent: {
    name: 'Matching Detective Agent',
    purpose: 'Search active opposite-type reports, run bounded Gemini photo comparison, and rank candidates.',
    poweredBy: 'Hybrid Gemini + Deterministic',
  },
  notification_agent: {
    name: 'Notification Agent',
    purpose: 'Create deduplicated owner/finder alerts and broadcast updates across browser tabs.',
    poweredBy: 'Deterministic Workflow',
  },
  verification_agent: {
    name: 'Ownership Verification Agent',
    purpose: 'Generate non-leading verification questions and assess claimant answers against private evidence.',
    poweredBy: 'Google Gemini API',
  },
  recovery_agent: {
    name: 'Recovery Coordination Agent',
    purpose: 'Coordinate claim acceptance, confirmation codes, safe handover, and dual recovery confirmation.',
    poweredBy: 'Deterministic Workflow',
  },
};

async function startAgentEvent(
  workflowId: string,
  agentId: AgentIdentifier,
  taskSummary: string
): Promise<AgentEventRecord> {
  const meta = AGENT_META[agentId];
  const event: AgentEventRecord = {
    id: `evt-${crypto.randomUUID()}`,
    workflowId,
    agentId,
    agentName: meta.name,
    agentPurpose: meta.purpose,
    poweredBy: meta.poweredBy,
    taskSummary,
    status: 'Running',
    startedAt: new Date().toISOString(),
    completedAt: null,
    durationMs: null,
    sanitizedOutputSummary: 'Executing...',
  };
  await getDb().agent_events.add(event);
  return event;
}

async function pruneStaleUnconfiguredErrors(exceptEventId?: string): Promise<void> {
  const db = getDb();
  const existing = await db.agent_events.toArray();
  const staleIds = existing
    .filter((row) => row.id !== exceptEventId && isStaleUnconfiguredAgentEvent(row))
    .map((row) => row.id);
  if (staleIds.length > 0) {
    await db.agent_events.bulkDelete(staleIds);
  }
}

async function finishAgentEvent(
  event: AgentEventRecord,
  status: AgentExecutionStatus,
  sanitizedOutputSummary: string
): Promise<void> {
  const completedAt = new Date().toISOString();
  const durationMs = Math.max(0, Date.parse(completedAt) - Date.parse(event.startedAt));
  await getDb().agent_events.update(event.id, {
    status,
    completedAt,
    durationMs,
    sanitizedOutputSummary,
  });
}

/**
 * Vision Intelligence Agent: checks content-hash cache first, otherwise calls /api/analyze-image.
 */
export async function runVisionIntelligenceAgent(params: {
  imageHash: string;
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  onStep?: (step: DetectiveStepState) => void;
}): Promise<{ analysis: GeminiVisionResult; cached: boolean; model: string }> {
  const existingInFlight = inFlightVisionRequests.get(params.imageHash);
  if (existingInFlight) {
    return existingInFlight;
  }

  const runPromise = (async (): Promise<{
    analysis: GeminiVisionResult;
    cached: boolean;
    model: string;
  }> => {
    const db = getDb();
    const workflowId = `wf-vision-${params.imageHash.slice(0, 10)}`;
    params.onStep?.('Analysing image');
    broadcastDrishtiEvent('AI_ANALYSIS_STARTED', workflowId, 'Analyzing item photograph');

    const evt = await startAgentEvent(
      workflowId,
      'vision_agent',
      'Inspect uploaded or captured photograph and extract structured visual attributes'
    );

    try {
      const cached = await db.image_analysis.get(params.imageHash);
      const cacheVersionMatches =
        cached && (!cached.schemaVersion || cached.schemaVersion === PROMPT_SCHEMA_VERSION);
      if (cached && cacheVersionMatches) {
        params.onStep?.('Extracting visual characteristics');
        await finishAgentEvent(
          evt,
          'Completed',
          `Reused cached Gemini vision analysis (${cached.result.item_name ?? 'item'}) from content hash.`
        );
        await pruneStaleUnconfiguredErrors();
        broadcastDrishtiEvent('AI_ANALYSIS_COMPLETED', workflowId, 'Vision analysis ready (cached)');
        return { analysis: cached.result, cached: true, model: cached.model };
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 55_000);
      let res: Response;
      try {
        res = await fetch('/api/analyze-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: params.imageBase64,
            mimeType: params.mimeType,
          }),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeoutId);
      }

      const json = await res.json();
      if (!res.ok || !json.ok) {
        const msg = json?.error?.message ?? 'Image analysis failed.';
        await finishAgentEvent(evt, 'Failed', msg);
        if (/missing GEMINI_API_KEY|not configured on this server/i.test(msg)) {
          await pruneStaleUnconfiguredErrors(evt.id);
        }
        broadcastDrishtiEvent('AI_ANALYSIS_FAILED', workflowId, msg);
        throw new Error(msg);
      }

      params.onStep?.('Extracting visual characteristics');
      const analysis = json.data.analysis as GeminiVisionResult;
      const model = String(json.data.model ?? 'gemini-3.5-flash-lite');

      await db.image_analysis.put({
        imageHash: params.imageHash,
        result: analysis,
        model,
        schemaVersion: PROMPT_SCHEMA_VERSION,
        analyzedAt: new Date().toISOString(),
      });

      const summary = analysis.item_detected
        ? `Detected "${analysis.item_name ?? 'item'}" (${analysis.category ?? 'uncategorized'}); colors: ${analysis.colors.join(', ') || 'unclear'}.`
        : 'No single clear item detected in photograph; manual details requested.';

      await finishAgentEvent(
        evt,
        analysis.multiple_items_detected || !analysis.item_detected ? 'Requires Review' : 'Completed',
        summary
      );
      await pruneStaleUnconfiguredErrors();
      broadcastDrishtiEvent('AI_ANALYSIS_COMPLETED', workflowId, summary);

      return { analysis, cached: false, model };
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'Vision analysis failed.';
      const message =
        err instanceof Error && err.name === 'AbortError'
          ? 'Image analysis request timed out. Your photo is preserved—please retry.'
          : rawMsg;
      const existing = await db.agent_events.get(evt.id);
      if (existing?.status === 'Running') {
        await finishAgentEvent(evt, 'Failed', message);
      }
      broadcastDrishtiEvent('AI_ANALYSIS_FAILED', workflowId, message);
      throw new Error(message);
    }
  })();

  inFlightVisionRequests.set(params.imageHash, runPromise);
  try {
    return await runPromise;
  } finally {
    inFlightVisionRequests.delete(params.imageHash);
  }
}

async function runBoundedDirectImageComparison(
  lost: ReportRecord,
  found: ReportRecord
): Promise<DirectImageComparisonResult | null> {
  if (!lost.imageId || !found.imageId) return null;
  const db = getDb();
  const [lostImg, foundImg] = await Promise.all([
    db.images.get(lost.imageId),
    db.images.get(found.imageId),
  ]);
  if (!lostImg || !foundImg) return null;

  const [lostBase64, foundBase64] = await Promise.all([
    blobToBase64(lostImg.blob),
    blobToBase64(foundImg.blob),
  ]);

  try {
    const res = await fetch('/api/compare-images', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lostImageBase64: lostBase64,
        lostMimeType: lostImg.mimeType,
        foundImageBase64: foundBase64,
        foundMimeType: foundImg.mimeType,
        lostSummary: `${lost.itemName} (${lost.primaryColor}) - ${lost.description}`.slice(0, 480),
        foundSummary: `${found.itemName} (${found.primaryColor}) - ${found.description}`.slice(0, 480),
      }),
    });
    const json = await res.json();
    if (!res.ok || !json.ok) return null;
    return json.data.comparison as DirectImageComparisonResult;
  } catch {
    return null;
  }
}

export interface SubmitLostReportInput {
  submissionKey: string;
  itemName: string;
  category: string;
  description: string;
  primaryColor: string;
  brand: string | null;
  location: string;
  coordinates: GeoCoordinates | null;
  occurredAt: string;
  distinctiveCharacteristics: string[];
  privateOwnershipInfo: string | null;
  imageRecord: StoredImageRecord | null;
  aiAnalysis: GeminiVisionResult | null;
  provenance: ReportFieldProvenance;
}

export interface SubmitFoundReportInput {
  submissionKey: string;
  itemName: string;
  category: string;
  description: string;
  primaryColor: string;
  brand: string | null;
  location: string;
  coordinates: GeoCoordinates | null;
  occurredAt: string;
  distinctiveCharacteristics: string[];
  privateDistinguishingEvidence: string;
  suggestedHandoverLocation: string;
  handoverCoordinates: GeoCoordinates | null;
  imageRecord: StoredImageRecord | null;
  aiAnalysis: GeminiVisionResult | null;
  provenance: ReportFieldProvenance;
}

async function persistAndMatchReportWorkflow(params: {
  report: ReportRecord;
  imageRecord: StoredImageRecord | null;
  matchForeignKey: 'lostReportId' | 'foundReportId';
  oppositeType: 'lost' | 'found';
  syncEvent: 'LOST_REPORT_CREATED' | 'FOUND_REPORT_CREATED';
  syncLabel: string;
  onProgress?: (snapshot: LiveDetectiveSnapshot) => void;
}): Promise<{ report: ReportRecord; matchesCreated: MatchRecord[]; snapshot: LiveDetectiveSnapshot }> {
  const db = getDb();
  const { report } = params;

  const duplicate = await db.reports
    .where('submissionKey')
    .equals(report.submissionKey)
    .first();
  if (duplicate) {
    const existingMatches = await db.matches
      .where(params.matchForeignKey)
      .equals(duplicate.id)
      .toArray();
    return {
      report: duplicate,
      matchesCreated: existingMatches,
      snapshot: {
        workflowId: `wf-match-${duplicate.id.slice(0, 10)}`,
        step: existingMatches.length > 0 ? 'Completed' : 'No compatible match',
        imageId: duplicate.imageId,
        candidatesChecked: existingMatches.length,
        matchesCreated: existingMatches.length,
        notificationSent: existingMatches.length > 0,
        errorMessage: null,
        startedAt: duplicate.createdAt,
        completedAt: duplicate.updatedAt,
        durationMs: 0,
        analysis: duplicate.aiAnalysis,
      },
    };
  }

  try {
    await db.transaction('rw', [db.images, db.reports], async () => {
      if (params.imageRecord) {
        await db.images.put(params.imageRecord);
      }
      await db.reports.add(report);
    });
  } catch (err) {
    if (isQuotaExceededError(err)) {
      throw new Error(
        'Browser storage quota exceeded. Please remove older reports or reset demo data.'
      );
    }
    throw err;
  }

  broadcastDrishtiEvent(params.syncEvent, report.id, `${params.syncLabel}: ${report.itemName}`);

  const oppositeReports = await db.reports
    .where('type')
    .equals(params.oppositeType)
    .toArray();

  const { matchesCreated, snapshot } = await executeOneToManyMatching(
    report,
    oppositeReports,
    params.onProgress
  );

  return { report, matchesCreated, snapshot };
}

export async function submitLostReportWorkflow(
  input: SubmitLostReportInput,
  onProgress?: (snapshot: LiveDetectiveSnapshot) => void
): Promise<{ report: ReportRecord; matchesCreated: MatchRecord[]; snapshot: LiveDetectiveSnapshot }> {
  const now = new Date().toISOString();
  const report: ReportRecord = {
    id: `lost-${crypto.randomUUID()}`,
    submissionKey: input.submissionKey,
    participantId: getPortalParticipantId('owner'),
    portal: 'owner',
    type: 'lost',
    itemName: input.itemName,
    category: input.category,
    description: input.description,
    primaryColor: input.primaryColor,
    brand: input.brand,
    location: input.location,
    coordinates: input.coordinates,
    occurredAt: input.occurredAt,
    distinctiveCharacteristics: input.distinctiveCharacteristics,
    privateOwnershipInfo: input.privateOwnershipInfo,
    privateDistinguishingEvidence: null,
    suggestedHandoverLocation: null,
    handoverCoordinates: null,
    imageId: input.imageRecord?.id ?? null,
    imageHash: input.imageRecord?.hash ?? null,
    aiAnalysis: input.aiAnalysis,
    provenance: input.provenance,
    status: 'Searching',
    matchLockKey: null,
    createdAt: now,
    updatedAt: now,
  };

  return persistAndMatchReportWorkflow({
    report,
    imageRecord: input.imageRecord,
    matchForeignKey: 'lostReportId',
    oppositeType: 'found',
    syncEvent: 'LOST_REPORT_CREATED',
    syncLabel: 'Lost report',
    onProgress,
  });
}

export async function submitFoundReportWorkflow(
  input: SubmitFoundReportInput,
  onProgress?: (snapshot: LiveDetectiveSnapshot) => void
): Promise<{ report: ReportRecord; matchesCreated: MatchRecord[]; snapshot: LiveDetectiveSnapshot }> {
  const now = new Date().toISOString();
  const report: ReportRecord = {
    id: `found-${crypto.randomUUID()}`,
    submissionKey: input.submissionKey,
    participantId: getPortalParticipantId('finder'),
    portal: 'finder',
    type: 'found',
    itemName: input.itemName,
    category: input.category,
    description: input.description,
    primaryColor: input.primaryColor,
    brand: input.brand,
    location: input.location,
    coordinates: input.coordinates,
    occurredAt: input.occurredAt,
    distinctiveCharacteristics: input.distinctiveCharacteristics,
    privateOwnershipInfo: null,
    privateDistinguishingEvidence: input.privateDistinguishingEvidence,
    suggestedHandoverLocation: input.suggestedHandoverLocation,
    handoverCoordinates: input.handoverCoordinates,
    imageId: input.imageRecord?.id ?? null,
    imageHash: input.imageRecord?.hash ?? null,
    aiAnalysis: input.aiAnalysis,
    provenance: input.provenance,
    status: 'Searching',
    matchLockKey: null,
    createdAt: now,
    updatedAt: now,
  };

  return persistAndMatchReportWorkflow({
    report,
    imageRecord: input.imageRecord,
    matchForeignKey: 'foundReportId',
    oppositeType: 'lost',
    syncEvent: 'FOUND_REPORT_CREATED',
    syncLabel: 'Found report',
    onProgress,
  });
}

async function executeOneToManyMatching(
  triggerReport: ReportRecord,
  oppositeReports: ReportRecord[],
  onProgress?: (snapshot: LiveDetectiveSnapshot) => void
): Promise<{ matchesCreated: MatchRecord[]; snapshot: LiveDetectiveSnapshot }> {
  const db = getDb();
  const workflowId = `wf-match-${triggerReport.id.slice(0, 10)}`;
  const startedAt = new Date().toISOString();

  // Atomic tab lock with stale-lock recovery so concurrent tabs never duplicate work
  const nowMs = Date.now();
  const lockId = `lock-${nowMs}-${crypto.randomUUID()}`;
  let acquired = false;
  await db.transaction('rw', db.reports, async () => {
    const fresh = await db.reports.get(triggerReport.id);
    if (!fresh) return;
    const existingLock = fresh.matchLockKey;
    let isStale = !existingLock;
    if (existingLock?.startsWith('lock-')) {
      const tsStr = existingLock.split('-')[1];
      const lockTs = tsStr ? Number(tsStr) : Number.NaN;
      if (!Number.isNaN(lockTs) && nowMs - lockTs > STALE_WORKFLOW_LOCK_MS) {
        isStale = true;
      }
    }
    if (!existingLock || isStale) {
      await db.reports.update(triggerReport.id, { matchLockKey: lockId });
      acquired = true;
    }
  });

  if (!acquired) {
    const completedAt = new Date().toISOString();
    return {
      matchesCreated: [],
      snapshot: {
        workflowId,
        step: 'Completed',
        imageId: triggerReport.imageId,
        candidatesChecked: oppositeReports.length,
        matchesCreated: 0,
        notificationSent: false,
        errorMessage: null,
        startedAt,
        completedAt,
        durationMs: 0,
        analysis: triggerReport.aiAnalysis,
      },
    };
  }

  const snapshot: LiveDetectiveSnapshot = {
    workflowId,
    step: 'Searching existing reports',
    imageId: triggerReport.imageId,
    candidatesChecked: oppositeReports.length,
    matchesCreated: 0,
    notificationSent: false,
    errorMessage: null,
    startedAt,
    completedAt: null,
    durationMs: null,
    analysis: triggerReport.aiAnalysis,
  };
  const emitProgress = (patch: Partial<LiveDetectiveSnapshot>) => {
    Object.assign(snapshot, patch);
    onProgress?.({ ...snapshot });
  };
  emitProgress({});

  const contextEvt = await startAgentEvent(
    workflowId,
    'context_agent',
    `Analyze descriptions, timestamps, and location/GPS proximity across ${oppositeReports.length} opposite report(s)`
  );

  const preliminaryPairs: Array<{
    lost: ReportRecord;
    found: ReportRecord;
    preliminary: ReturnType<typeof scoreCandidatePair>;
  }> = [];
  const evaluatedCandidates: EvaluatedCandidateSummary[] = [];

  for (const candidate of oppositeReports) {
    const lost = triggerReport.type === 'lost' ? triggerReport : candidate;
    const found = triggerReport.type === 'found' ? triggerReport : candidate;
    const pre = preFilterCandidate(lost, found);
    if (!pre.compatible) {
      if (candidate.status !== 'Recovered' && candidate.status !== 'Closed') {
        evaluatedCandidates.push({
          lostReportId: lost.id,
          foundReportId: found.id,
          counterpartName: candidate.itemName,
          counterpartLocation: candidate.location,
          counterpartImageId: candidate.imageId,
          verdict: 'wrong_product',
          matchScore: 0,
          classification: 'insufficient_match',
          sameItemType: false,
          explanation: pre.reason ?? 'Incompatible item categories or brands.',
          similarities: [],
          contradictions: [pre.reason ?? 'Incompatible item type.'],
          uncertainties: [],
          directComparisonUsed: false,
        });
      }
      continue;
    }

    const preliminary = scoreCandidatePair(lost, found, null, DEFAULT_MATCHING_CONFIG);
    const bothHavePhotos = Boolean(lost.imageId && found.imageId);
    if (preliminary.match_score >= 45 || bothHavePhotos) {
      preliminaryPairs.push({ lost, found, preliminary });
    } else {
      evaluatedCandidates.push({
        lostReportId: lost.id,
        foundReportId: found.id,
        counterpartName: candidate.itemName,
        counterpartLocation: candidate.location,
        counterpartImageId: candidate.imageId,
        verdict: 'wrong_product',
        matchScore: preliminary.match_score,
        classification: preliminary.classification,
        sameItemType: null,
        explanation: preliminary.explanation,
        similarities: preliminary.similarities,
        contradictions: preliminary.contradictions,
        uncertainties: preliminary.uncertainties,
        directComparisonUsed: false,
      });
    }
  }

  await finishAgentEvent(
    contextEvt,
    'Completed',
    `Filtered ${oppositeReports.length} active report(s); ${preliminaryPairs.length} candidate(s) passed contextual & category checks.`
  );

  const matchEvt = await startAgentEvent(
    workflowId,
    'matching_agent',
    `Compare compatible candidate(s) and calculate weighted match scores`
  );

  try {
    emitProgress({ step: 'Comparing compatible candidates' });
    preliminaryPairs.sort(
      (a, b) => b.preliminary.match_score - a.preliminary.match_score
    );

    const createdMatches: MatchRecord[] = [];
    let directComparisonsRun = 0;

    for (const pair of preliminaryPairs) {
      const counterpart = triggerReport.type === 'lost' ? pair.found : pair.lost;
      let directComparison: DirectImageComparisonResult | null = null;
      if (
        pair.lost.imageId &&
        pair.found.imageId &&
        directComparisonsRun < MAX_DIRECT_IMAGE_COMPARISONS_PER_SUBMISSION
      ) {
        directComparisonsRun++;
        directComparison = await runBoundedDirectImageComparison(
          pair.lost,
          pair.found
        );
      }

      emitProgress({ step: 'Calculating similarity' });
      const finalBreakdown = scoreCandidatePair(
        pair.lost,
        pair.found,
        directComparison,
        DEFAULT_MATCHING_CONFIG
      );

      const verdict: ProductComparisonVerdict =
        finalBreakdown.classification === 'strong_candidate'
          ? 'same_product'
          : finalBreakdown.classification === 'possible_candidate'
            ? 'possible_match'
            : 'wrong_product';

      evaluatedCandidates.push({
        lostReportId: pair.lost.id,
        foundReportId: pair.found.id,
        counterpartName: counterpart.itemName,
        counterpartLocation: counterpart.location,
        counterpartImageId: counterpart.imageId,
        verdict,
        matchScore: finalBreakdown.match_score,
        classification: finalBreakdown.classification,
        sameItemType: directComparison ? directComparison.same_item_type : null,
        explanation: directComparison?.explanation || finalBreakdown.explanation,
        similarities: finalBreakdown.similarities,
        contradictions: finalBreakdown.contradictions,
        uncertainties: finalBreakdown.uncertainties,
        directComparisonUsed: Boolean(directComparison),
      });

      if (finalBreakdown.classification === 'insufficient_match') {
        continue;
      }

      const existing = await db.matches
        .filter(
          (m) =>
            m.lostReportId === pair.lost.id &&
            m.foundReportId === pair.found.id
        )
        .first();

      const now = new Date().toISOString();
      if (existing) {
        await db.matches.update(existing.id, {
          breakdown: finalBreakdown,
          updatedAt: now,
        });
        continue;
      }

      const matchRecord: MatchRecord = {
        id: `match-${crypto.randomUUID()}`,
        lostReportId: pair.lost.id,
        foundReportId: pair.found.id,
        status: 'active',
        breakdown: finalBreakdown,
        createdAt: now,
        updatedAt: now,
      };
      await db.matches.add(matchRecord);
      createdMatches.push(matchRecord);

      await db.reports.update(pair.lost.id, {
        status: 'Potential Match',
        updatedAt: now,
      });
      await db.reports.update(pair.found.id, {
        status: 'Potential Match',
        updatedAt: now,
      });

      broadcastDrishtiEvent(
        'MATCH_CREATED',
        matchRecord.id,
        `Match ${finalBreakdown.match_score}% between "${pair.lost.itemName}" and "${pair.found.itemName}"`
      );

      if (
        finalBreakdown.evidence_coverage >=
        DEFAULT_MATCHING_CONFIG.thresholds.minimumEvidenceCoverageForNotification
      ) {
        emitProgress({ step: 'Sending match notification' });
        const notifEvt = await startAgentEvent(
          workflowId,
          'notification_agent',
          `Notify User 1 (Owner) about potential match (${finalBreakdown.match_score}%)`
        );
        const notifRes = await createNotificationIfUnique({
          dedupeKey: `match:${pair.lost.id}:${pair.found.id}:owner`,
          recipientPortal: 'owner',
          eventType: 'potential_match_identified',
          title: `Drishti found a potential match!`,
          message: `Found "${pair.found.itemName}" near ${pair.found.location} (${finalBreakdown.match_score}% match for your "${pair.lost.itemName}").`,
          relatedId: matchRecord.id,
        });
        await finishAgentEvent(
          notifEvt,
          'Completed',
          notifRes.created
            ? 'Created deduplicated match notification and broadcast across tabs.'
            : 'Skipped duplicate notification.'
        );
        emitProgress({ notificationSent: true });
      }
    }

    const ranked = rankMatches(createdMatches);
    await finishAgentEvent(
      matchEvt,
      'Completed',
      `Evaluated ${preliminaryPairs.length} compatible pair(s) (${directComparisonsRun} Gemini photo comparison(s)); created ${ranked.length} match(es).`
    );

    const completedAt = new Date().toISOString();
    evaluatedCandidates.sort((a, b) => b.matchScore - a.matchScore);
    emitProgress({
      step: ranked.length > 0 ? 'Completed' : 'No compatible match',
      matchesCreated: ranked.length,
      evaluatedCandidates,
      completedAt,
      durationMs: Math.max(0, Date.parse(completedAt) - Date.parse(startedAt)),
    });

    return { matchesCreated: ranked, snapshot };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Matching workflow failed.';
    await finishAgentEvent(matchEvt, 'Failed', message);
    const completedAt = new Date().toISOString();
    emitProgress({
      step: 'Processing failed',
      errorMessage: message,
      completedAt,
      durationMs: Math.max(0, Date.parse(completedAt) - Date.parse(startedAt)),
    });
    throw err;
  } finally {
    await db.transaction('rw', db.reports, async () => {
      const fresh = await db.reports.get(triggerReport.id);
      if (fresh?.matchLockKey === lockId) {
        await db.reports.update(triggerReport.id, { matchLockKey: null });
      }
    });
  }
}

export async function rescanReportMatchesWorkflow(
  reportId: string,
  onProgress?: (snapshot: LiveDetectiveSnapshot) => void
): Promise<{ matchesCreated: MatchRecord[]; snapshot: LiveDetectiveSnapshot }> {
  const db = getDb();
  const report = await db.reports.get(reportId);
  if (!report) {
    throw new Error('Report not found for rescan.');
  }

  // Clear lock so explicit user rescan can re-evaluate against newly uploaded opposite photos
  await db.reports.update(report.id, { matchLockKey: null });
  const oppositeType = report.type === 'lost' ? 'found' : 'lost';
  const oppositeReports = await db.reports
    .where('type')
    .equals(oppositeType)
    .toArray();

  return executeOneToManyMatching(
    { ...report, matchLockKey: null },
    oppositeReports,
    onProgress
  );
}

export async function initiateOwnershipClaimWorkflow(
  matchId: string
): Promise<ClaimRecord> {
  const db = getDb();
  const existingClaim = await db.claims.where('matchId').equals(matchId).first();
  if (existingClaim && existingClaim.status !== 'Claim Rejected') {
    return existingClaim;
  }

  const match = await db.matches.get(matchId);
  if (!match) throw new Error('Match record not found.');

  const [lost, found] = await Promise.all([
    db.reports.get(match.lostReportId),
    db.reports.get(match.foundReportId),
  ]);
  if (!lost || !found) {
    throw new Error('Associated lost or found report not found.');
  }

  const workflowId = `wf-verify-${matchId.slice(0, 10)}`;
  const evt = await startAgentEvent(
    workflowId,
    'verification_agent',
    `Generate non-leading ownership questions for "${found.itemName}"`
  );

  let questions: VerificationQuestion[] = [];
  let requiresHumanReviewOnly = false;

  try {
    const privEvidence = found.privateDistinguishingEvidence?.trim() ?? '';
    if (privEvidence.length < 8) {
      requiresHumanReviewOnly = true;
    } else {
      const res = await fetch('/api/generate-questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemName: found.itemName,
          category: found.category,
          publicDescription: found.description,
          privateEvidence: privEvidence,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        const msg = json?.error?.message ?? 'Could not generate ownership questions.';
        await finishAgentEvent(evt, 'Failed', msg);
        throw new Error(msg);
      }

      requiresHumanReviewOnly = Boolean(json.data.requires_human_review);
      questions = (json.data.questions ?? []) as VerificationQuestion[];
    }

    const now = new Date().toISOString();
    const initialStatus = requiresHumanReviewOnly
      ? 'Claim Under Review'
      : 'Ownership Verification';

    const claim: ClaimRecord = {
      id: `claim-${crypto.randomUUID()}`,
      matchId: match.id,
      lostReportId: lost.id,
      foundReportId: found.id,
      claimantParticipantId: getPortalParticipantId('owner'),
      status: initialStatus,
      questions,
      requiresHumanReviewOnly,
      answers: [],
      assessment: null,
      attemptCount: 0,
      maxAttempts: 2,
      reviewerDecision: null,
      reviewerReason: null,
      createdAt: now,
      updatedAt: now,
    };

    await db.transaction(
      'rw',
      [db.claims, db.matches, db.reports],
      async () => {
        await db.claims.add(claim);
        await db.matches.update(match.id, { status: 'claimed', updatedAt: now });
        await db.reports.update(lost.id, { status: initialStatus, updatedAt: now });
        await db.reports.update(found.id, { status: initialStatus, updatedAt: now });
      }
    );

    await finishAgentEvent(
      evt,
      requiresHumanReviewOnly ? 'Requires Review' : 'Completed',
      requiresHumanReviewOnly
        ? 'Private evidence insufficient for automated questions; routed directly to User 2 review.'
        : `Generated ${questions.length} non-leading verification question(s).`
    );

    broadcastDrishtiEvent('CLAIM_SUBMITTED', claim.id, `Claim started for ${found.itemName}`);

    await createNotificationIfUnique({
      dedupeKey: `claim:${claim.id}:initiated`,
      recipientPortal: 'finder',
      eventType: 'ownership_claim_initiated',
      title: `Ownership claim initiated for "${found.itemName}"`,
      message: 'User 1 selected "This May Be My Item" and started ownership verification.',
      relatedId: claim.id,
    });

    return claim;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Claim initiation failed.';
    const currentEvt = await db.agent_events.get(evt.id);
    if (currentEvt?.status === 'Running') {
      await finishAgentEvent(evt, 'Failed', message);
    }
    throw err;
  }
}

export async function submitVerificationAnswersWorkflow(
  claimId: string,
  answers: VerificationAnswer[]
): Promise<ClaimRecord> {
  const db = getDb();
  const claim = await db.claims.get(claimId);
  if (!claim) throw new Error('Claim not found.');

  if (claim.attemptCount >= claim.maxAttempts) {
    throw new Error('Maximum verification attempts reached for this claim.');
  }

  const found = await db.reports.get(claim.foundReportId);
  if (!found) throw new Error('Found report not found.');

  const workflowId = `wf-assess-${claimId.slice(0, 10)}`;
  const evt = await startAgentEvent(
    workflowId,
    'verification_agent',
    `Assess User 1 verification answers for "${found.itemName}"`
  );

  try {
    const res = await fetch('/api/verify-ownership', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        itemName: found.itemName,
        privateEvidence: found.privateDistinguishingEvidence ?? 'No private evidence',
        questionsAndAnswers: answers.map((a) => ({
          question: a.question,
          answer: a.answer,
        })),
      }),
    });

    const json = await res.json();
    if (!res.ok || !json.ok) {
      const msg = json?.error?.message ?? 'Verification assessment failed.';
      await finishAgentEvent(evt, 'Failed', msg);
      throw new Error(msg);
    }

    const assessment = json.data.assessment as OwnershipAssessmentResult;
    const now = new Date().toISOString();
    const nextStatus = 'Claim Under Review' as const;

    const updatedClaim: ClaimRecord = {
      ...claim,
      answers,
      assessment,
      attemptCount: claim.attemptCount + 1,
      status: nextStatus,
      updatedAt: now,
    };

    await db.transaction('rw', [db.claims, db.reports], async () => {
      await db.claims.put(updatedClaim);
      await db.reports.update(claim.lostReportId, { status: nextStatus, updatedAt: now });
      await db.reports.update(claim.foundReportId, { status: nextStatus, updatedAt: now });
    });

    await finishAgentEvent(
      evt,
      'Requires Review',
      `Assessment: ${assessment.assessment}. ${assessment.public_summary}`
    );

    broadcastDrishtiEvent(
      'VERIFICATION_COMPLETED',
      claim.id,
      `Verification assessed: ${assessment.assessment}`
    );

    await createNotificationIfUnique({
      dedupeKey: `verify:${claim.id}:attempt:${updatedClaim.attemptCount}`,
      recipientPortal: 'finder',
      eventType: 'verification_completed',
      title: `Claim ready for review: "${found.itemName}"`,
      message: `Gemini evidence assessment: ${assessment.assessment}. Review answers and accept or reject in Finder Portal.`,
      relatedId: claim.id,
    });

    return updatedClaim;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Answer assessment failed.';
    const currentEvt = await db.agent_events.get(evt.id);
    if (currentEvt?.status === 'Running') {
      await finishAgentEvent(evt, 'Failed', message);
    }
    throw err;
  }
}

export async function processFinderClaimDecisionWorkflow(params: {
  claimId: string;
  decision: 'accepted' | 'rejected';
  reason: string;
  handoverLocation?: string;
  handoverCoordinates?: GeoCoordinates | null;
}): Promise<RecoveryRecord | null> {
  const db = getDb();
  const claim = await db.claims.get(params.claimId);
  if (!claim) throw new Error('Claim not found.');

  const [found, allClaims] = await Promise.all([
    db.reports.get(claim.foundReportId),
    db.claims.toArray(),
  ]);
  if (!found) throw new Error('Found report not found.');

  const targetStatus =
    params.decision === 'accepted' ? 'Claim Accepted' : 'Claim Rejected';
  assertValidStatusTransition(claim.status, targetStatus);

  if (
    params.decision === 'accepted' &&
    hasConflictingAcceptedClaim(allClaims, claim)
  ) {
    throw new Error(
      'Another claim for this lost or found item is already accepted or recovered.'
    );
  }

  const workflowId = `wf-recovery-${claim.id.slice(0, 10)}`;
  const evt = await startAgentEvent(
    workflowId,
    'recovery_agent',
    `Process User 2 claim decision (${params.decision}) for "${found.itemName}"`
  );

  const now = new Date().toISOString();
  const chosenHandover =
    params.handoverLocation?.trim() ||
    found.suggestedHandoverLocation ||
    'Campus Security & Lost-and-Found Desk';
  const chosenCoords = params.handoverCoordinates ?? found.handoverCoordinates ?? found.coordinates ?? null;
  const confirmationCode = generateDemoConfirmationCode();
  const handoverInstructions = buildSafeHandoverInstructions(
    chosenHandover,
    found.itemName,
    confirmationCode
  );

  let recoveryRecord: RecoveryRecord | null = null;

  await db.transaction(
    'rw',
    [db.claims, db.reports, db.matches, db.recovery_records],
    async () => {
      if (params.decision === 'accepted') {
        assertValidStatusTransition('Claim Accepted', 'Handover Ready');
        await db.claims.update(claim.id, {
          status: 'Handover Ready',
          reviewerDecision: 'accepted',
          reviewerReason: params.reason.trim(),
          updatedAt: now,
        });
        await db.reports.update(claim.lostReportId, {
          status: 'Handover Ready',
          updatedAt: now,
        });
        await db.reports.update(claim.foundReportId, {
          status: 'Handover Ready',
          updatedAt: now,
        });

        recoveryRecord = {
          id: `rec-${crypto.randomUUID()}`,
          claimId: claim.id,
          matchId: claim.matchId,
          lostReportId: claim.lostReportId,
          foundReportId: claim.foundReportId,
          status: 'Handover Ready',
          handoverLocation: chosenHandover,
          handoverCoordinates: chosenCoords,
          handoverLocationConfirmed: true,
          confirmationCode,
          handoverCodeExpiresAt: computeHandoverCodeExpiryIso(),
          codeAttemptCount: 0,
          maxCodeAttempts: MAX_HANDOVER_CODE_ATTEMPTS,
          ownerConfirmed: false,
          finderConfirmed: false,
          reviewerNotes: params.reason.trim(),
          history: [
            {
              fromStatus: claim.status,
              toStatus: 'Claim Accepted',
              actorLabel: 'User 2 (Finder)',
              note: params.reason.trim(),
              timestamp: now,
            },
            {
              fromStatus: 'Claim Accepted',
              toStatus: 'Handover Ready',
              actorLabel: 'Recovery Coordination Agent',
              note: `Handover ready at "${chosenHandover}" with demonstration confirmation code ${confirmationCode}.`,
              timestamp: now,
            },
          ],
          createdAt: now,
          updatedAt: now,
        };
        await db.recovery_records.add(recoveryRecord);
      } else {
        await db.claims.update(claim.id, {
          status: 'Claim Rejected',
          reviewerDecision: 'rejected',
          reviewerReason: params.reason.trim(),
          updatedAt: now,
        });
        await db.matches.update(claim.matchId, {
          status: 'active',
          updatedAt: now,
        });
        await db.reports.update(claim.lostReportId, {
          status: 'Potential Match',
          updatedAt: now,
        });
        await db.reports.update(claim.foundReportId, {
          status: 'Potential Match',
          updatedAt: now,
        });
      }
    }
  );

  await finishAgentEvent(
    evt,
    'Completed',
    params.decision === 'accepted'
      ? `Claim accepted; Handover Ready at "${chosenHandover}".`
      : 'Claim rejected; match returned to active candidate pool.'
  );

  if (params.decision === 'accepted') {
    broadcastDrishtiEvent('HANDOVER_READY', claim.id, handoverInstructions);
  }

  await createNotificationIfUnique({
    dedupeKey: `decision:${claim.id}:${params.decision}:${now.slice(0, 16)}`,
    recipientPortal: 'owner',
    eventType: params.decision === 'accepted' ? 'handover_ready' : 'claim_rejected',
    title:
      params.decision === 'accepted'
        ? `Claim Accepted — Handover Ready for "${found.itemName}"`
        : `Claim Rejected for "${found.itemName}"`,
    message:
      params.decision === 'accepted'
        ? handoverInstructions
        : `Reason: ${params.reason.trim()}`,
    relatedId: claim.id,
  });

  return recoveryRecord;
}

/**
 * Dual confirmation handover step: both User 1 (Owner) and User 2 (Finder) must
 * enter the demonstration confirmation code and confirm physical handover before
 * the item transitions to Recovered.
 */
export async function confirmPortalHandoverWorkflow(params: {
  recoveryId: string;
  portal: PortalType;
  enteredCode: string;
}): Promise<RecoveryRecord> {
  const db = getDb();
  const rec = await db.recovery_records.get(params.recoveryId);
  if (!rec) throw new Error('Recovery record not found.');

  if (rec.status === 'Recovered') {
    throw new Error('This item is already marked Recovered.');
  }

  if (isHandoverCodeExpired(rec.handoverCodeExpiresAt)) {
    throw new Error(
      'This demonstration handover confirmation code has expired. Ask User 2 to review and reissue handover.'
    );
  }

  const maxCodeAttempts = rec.maxCodeAttempts ?? MAX_HANDOVER_CODE_ATTEMPTS;
  const currentAttempts = rec.codeAttemptCount ?? 0;
  if (currentAttempts >= maxCodeAttempts) {
    throw new Error(
      'Maximum handover confirmation attempts reached for this record.'
    );
  }

  if (
    params.enteredCode.trim().toUpperCase() !== rec.confirmationCode.toUpperCase()
  ) {
    await db.recovery_records.update(rec.id, {
      codeAttemptCount: currentAttempts + 1,
      updatedAt: new Date().toISOString(),
    });
    throw new Error(
      'Confirmation code does not match. Please verify the 6-character demonstration handover code.'
    );
  }

  const nextOwnerConfirmed =
    params.portal === 'owner' ? true : rec.ownerConfirmed;
  const nextFinderConfirmed =
    params.portal === 'finder' ? true : rec.finderConfirmed;

  if (
    (params.portal === 'owner' && rec.ownerConfirmed) ||
    (params.portal === 'finder' && rec.finderConfirmed)
  ) {
    throw new Error('Your portal has already confirmed this handover.');
  }

  const bothConfirmed = nextOwnerConfirmed && nextFinderConfirmed;
  const targetStatus = bothConfirmed ? 'Recovered' : 'Awaiting Confirmation';
  assertValidStatusTransition(rec.status, targetStatus);

  const workflowId = `wf-handover-${rec.id.slice(0, 10)}`;
  const evt = await startAgentEvent(
    workflowId,
    'recovery_agent',
    bothConfirmed
      ? 'Finalize dual handover confirmation and mark item Recovered'
      : `Record ${params.portal === 'owner' ? 'Owner received' : 'Finder handed over'} confirmation`
  );

  const now = new Date().toISOString();
  const actorLabel =
    params.portal === 'owner' ? 'User 1 (Owner)' : 'User 2 (Finder)';
  const note =
    params.portal === 'owner'
      ? 'Owner confirmed item received.'
      : 'Finder confirmed item handed over.';

  const updated: RecoveryRecord = {
    ...rec,
    status: targetStatus,
    ownerConfirmed: nextOwnerConfirmed,
    finderConfirmed: nextFinderConfirmed,
    updatedAt: now,
    history: [
      ...rec.history,
      {
        fromStatus: rec.status,
        toStatus: targetStatus,
        actorLabel,
        note,
        timestamp: now,
      },
    ],
  };

  await db.transaction(
    'rw',
    [db.recovery_records, db.claims, db.matches, db.reports],
    async () => {
      await db.recovery_records.put(updated);
      await db.claims.update(rec.claimId, { status: targetStatus, updatedAt: now });
      await db.reports.update(rec.lostReportId, { status: targetStatus, updatedAt: now });
      await db.reports.update(rec.foundReportId, { status: targetStatus, updatedAt: now });
      if (bothConfirmed) {
        await db.matches.update(rec.matchId, { status: 'recovered', updatedAt: now });
      }
    }
  );

  await finishAgentEvent(
    evt,
    'Completed',
    bothConfirmed
      ? 'Both Owner and Finder confirmed handover; case closed as Recovered.'
      : `${actorLabel} confirmed handover; awaiting counterpart confirmation.`
  );

  if (bothConfirmed) {
    broadcastDrishtiEvent('RECOVERY_COMPLETED', rec.id, 'Item marked Recovered');
    await Promise.all([
      createNotificationIfUnique({
        dedupeKey: `recovered:${rec.id}:owner`,
        recipientPortal: 'owner',
        eventType: 'item_recovered',
        title: 'Item Recovered!',
        message: 'Both parties confirmed the handover. Recovery is complete.',
        relatedId: rec.id,
      }),
      createNotificationIfUnique({
        dedupeKey: `recovered:${rec.id}:finder`,
        recipientPortal: 'finder',
        eventType: 'item_recovered',
        title: 'Item Recovered!',
        message: 'Both parties confirmed the handover. Thank you for returning the item!',
        relatedId: rec.id,
      }),
    ]);
  } else {
    broadcastDrishtiEvent('HANDOVER_READY', rec.id, note);
  }

  return updated;
}

export async function dismissMatchWorkflow(matchId: string): Promise<void> {
  const db = getDb();
  const match = await db.matches.get(matchId);
  if (!match) return;
  const now = new Date().toISOString();
  await db.matches.update(matchId, { status: 'dismissed', updatedAt: now });
  broadcastDrishtiEvent('MATCH_CREATED', matchId, 'Match dismissed by owner');
}

export async function sendCaughtItemMessageToOwnerWorkflow(params: {
  foundReportId: string;
  lostReportId?: string;
  matchId?: string;
  customMessage: string;
}): Promise<void> {
  const db = getDb();
  const found = await db.reports.get(params.foundReportId);
  if (!found) {
    throw new Error('Found report not found.');
  }

  const workflowId = `wf-msg-${found.id.slice(0, 10)}`;
  const evt = await startAgentEvent(
    workflowId,
    'notification_agent',
    `Send direct caught-item message to User 1 for "${found.itemName}"`
  );

  const locText = found.coordinates
    ? `${found.location} (GPS: ${found.coordinates.latitude}, ${found.coordinates.longitude})`
    : found.location;

  const trimmed = params.customMessage.trim();
  const fullMessage = trimmed
    ? `${trimmed} — Found location: ${locText}.`
    : `Your item "${found.itemName}" is caught/found at ${locText}. Check your Owner Portal to verify ownership.`;

  await createNotificationIfUnique({
    dedupeKey: `finder-msg:${found.id}:${Date.now()}`,
    recipientPortal: 'owner',
    eventType: 'potential_match_identified',
    title: `Your item is caught / found! (${found.itemName})`,
    message: fullMessage,
    relatedId: params.matchId ?? found.id,
  });

  await finishAgentEvent(
    evt,
    'Completed',
    `Sent custom caught-item alert with location (${locText}) to User 1 Portal.`
  );
}
