import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  confirmPortalHandoverWorkflow,
  dismissMatchWorkflow,
  initiateOwnershipClaimWorkflow,
  processFinderClaimDecisionWorkflow,
  runVisionIntelligenceAgent,
  submitFoundReportWorkflow,
  submitLostReportWorkflow,
  submitVerificationAnswersWorkflow,
} from '@/lib/agents/orchestrator';
import {
  clearAgentTimelineEvents,
  clearAllDrishtiData,
  getDb,
  purgeStaleUnconfiguredAgentEvents,
} from '@/lib/storage/db';
import { loadSyntheticDemoData } from '@/lib/storage/demo-data';
import {
  markAllNotificationsAsReadForPortal,
  markNotificationAsRead,
} from '@/lib/workflows/notifications';
import type { DetectiveStepState } from '@/types/drishti';

describe('Drishti Multi-Agent Orchestrator & Dual-Confirmation Workflows', () => {
  beforeEach(async () => {
    await clearAllDrishtiData();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('caches vision analysis by image content hash and reports live steps', async () => {
    const steps: DetectiveStepState[] = [];
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          data: {
            analysis: {
              item_detected: true,
              item_name: 'Earbud case',
              category: 'Electronics',
              brand: null,
              colors: ['black'],
              material: 'plastic',
              shape: 'rounded',
              distinctive_features: ['matte lid', 'corner scratch'],
              visible_damage: ['corner scratch'],
              description: 'Black earbud case',
              uncertainties: [],
              multiple_items_detected: false,
            },
            model: 'gemini-3.5-flash',
            durationMs: 250,
          },
        }),
        { status: 200 }
      )
    );

    const first = await runVisionIntelligenceAgent({
      imageHash: 'sha256-test-hash-1',
      imageBase64: 'AAAA',
      mimeType: 'image/jpeg',
      onStep: (s) => steps.push(s),
    });
    expect(first.cached).toBe(false);
    expect(steps).toContain('Analysing image');
    expect(steps).toContain('Extracting visual characteristics');

    const second = await runVisionIntelligenceAgent({
      imageHash: 'sha256-test-hash-1',
      imageBase64: 'AAAA',
      mimeType: 'image/jpeg',
    });
    expect(second.cached).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('executes one-to-many matching, verification, handover code generation, and dual confirmation recovery', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/generate-questions')) {
        return new Response(
          JSON.stringify({
            ok: true,
            data: {
              requires_human_review: false,
              reason: null,
              questions: [
                { id: 'q1', question: 'What initials are written inside the lid?' },
              ],
            },
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/verify-ownership')) {
        return new Response(
          JSON.stringify({
            ok: true,
            data: {
              assessment: {
                assessment: 'supported',
                public_summary: 'Claimant answer matched the hidden detail.',
                contradictions_detected: false,
                requires_reviewer_assessment: true,
              },
            },
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ ok: false }), { status: 404 });
    });

    const lostPayload = {
      submissionKey: 'dup-lost-key-1',
      itemName: 'Wireless Earbuds Case',
      category: 'Electronics Accessories',
      description: 'Matte black earbuds case with scratch on right corner.',
      primaryColor: 'Black',
      brand: null,
      location: 'Campus Library',
      coordinates: null,
      occurredAt: new Date(Date.now() - 3600_000).toISOString(),
      distinctiveCharacteristics: ['scratch on right corner'],
      privateOwnershipInfo: 'Initials R.K.',
      imageRecord: null,
      aiAnalysis: null,
      provenance: { aiDetectedFields: [], userCorrectedFields: [] },
    };

    const lost1 = await submitLostReportWorkflow(lostPayload);
    const lost2 = await submitLostReportWorkflow(lostPayload);
    expect(lost1.report.id).toBe(lost2.report.id);

    const progressSteps: DetectiveStepState[] = [];
    const found = await submitFoundReportWorkflow(
      {
        submissionKey: 'found-key-1',
        itemName: 'Earbuds Charging Case',
        category: 'Electronics',
        description: 'Found black earbuds charging case with right corner scuff.',
        primaryColor: 'Black',
        brand: null,
        location: 'Library Entrance',
        coordinates: null,
        occurredAt: new Date().toISOString(),
        distinctiveCharacteristics: ['scuff on right corner'],
        privateDistinguishingEvidence: 'Initials R.K. inside the top lid.',
        suggestedHandoverLocation: 'Library Security Desk',
        handoverCoordinates: null,
        imageRecord: null,
        aiAnalysis: null,
        provenance: { aiDetectedFields: [], userCorrectedFields: [] },
      },
      (snap) => progressSteps.push(snap.step)
    );

    expect(found.matchesCreated).toHaveLength(1);
    expect(progressSteps).toContain('Searching existing reports');
    expect(progressSteps).toContain('Completed');

    const match = found.matchesCreated[0]!;
    const claim = await initiateOwnershipClaimWorkflow(match.id);
    expect(claim.questions).toHaveLength(1);

    const assessed = await submitVerificationAnswersWorkflow(claim.id, [
      {
        questionId: 'q1',
        question: claim.questions[0]!.question,
        answer: 'Initials R.K.',
      },
    ]);
    expect(assessed.assessment?.assessment).toBe('supported');
    expect(assessed.status).toBe('Claim Under Review');

    const recovery = await processFinderClaimDecisionWorkflow({
      claimId: claim.id,
      decision: 'accepted',
      reason: 'Claimant correctly identified initials inside lid.',
    });
    expect(recovery?.status).toBe('Handover Ready');
    expect(recovery?.confirmationCode).toHaveLength(6);

    // Wrong code must fail
    await expect(
      confirmPortalHandoverWorkflow({
        recoveryId: recovery!.id,
        portal: 'finder',
        enteredCode: 'BADCOD',
      })
    ).rejects.toThrow();

    // First confirmation -> Awaiting Confirmation
    const afterFinder = await confirmPortalHandoverWorkflow({
      recoveryId: recovery!.id,
      portal: 'finder',
      enteredCode: recovery!.confirmationCode,
    });
    expect(afterFinder.status).toBe('Awaiting Confirmation');

    // Second confirmation -> Recovered
    const afterOwner = await confirmPortalHandoverWorkflow({
      recoveryId: recovery!.id,
      portal: 'owner',
      enteredCode: recovery!.confirmationCode,
    });
    expect(afterOwner.status).toBe('Recovered');

    const notifs = await getDb().notifications.toArray();
    expect(notifs.length).toBeGreaterThanOrEqual(4);
    await markNotificationAsRead(notifs[0]!.id);
    await markAllNotificationsAsReadForPortal('owner');

    const events = await getDb().agent_events.toArray();
    const agentIds = new Set(events.map((e) => e.agentId));
    expect(agentIds.has('context_agent')).toBe(true);
    expect(agentIds.has('matching_agent')).toBe(true);
    expect(agentIds.has('notification_agent')).toBe(true);
    expect(agentIds.has('verification_agent')).toBe(true);
    expect(agentIds.has('recovery_agent')).toBe(true);
  });

  it('loads synthetic demo data idempotently and supports dismissing matches', async () => {
    await loadSyntheticDemoData();
    await loadSyntheticDemoData();
    const reports = await getDb().reports.toArray();
    expect(reports).toHaveLength(2);

    const matches = await getDb().matches.toArray();
    await dismissMatchWorkflow(matches[0]!.id);
    const updated = await getDb().matches.get(matches[0]!.id);
    expect(updated?.status).toBe('dismissed');
  });

  it('purges stale missing GEMINI_API_KEY failures once vision succeeds and clears timeline', async () => {
    const db = getDb();
    await db.agent_events.bulkAdd([
      {
        id: 'evt-stale-1',
        workflowId: 'wf-old-1',
        agentId: 'vision_agent',
        agentName: 'Vision Intelligence Agent',
        agentPurpose: 'Inspect photo',
        poweredBy: 'Google Gemini API',
        taskSummary: 'Analyze photo',
        status: 'Failed',
        startedAt: '2026-12-09T10:00:00.000Z',
        completedAt: '2026-12-09T10:00:01.600Z',
        durationMs: 1600,
        sanitizedOutputSummary: 'Gemini AI is not configured on this server (missing GEMINI_API_KEY).',
      },
      {
        id: 'evt-ok-2',
        workflowId: 'wf-new-2',
        agentId: 'vision_agent',
        agentName: 'Vision Intelligence Agent',
        agentPurpose: 'Inspect photo',
        poweredBy: 'Google Gemini API',
        taskSummary: 'Analyze photo',
        status: 'Completed',
        startedAt: '2026-12-09T10:05:00.000Z',
        completedAt: '2026-12-09T10:05:02.000Z',
        durationMs: 2000,
        sanitizedOutputSummary: 'Detected "smartphone 3D CAD model".',
      },
    ]);

    const clean = await purgeStaleUnconfiguredAgentEvents();
    expect(clean.map((e) => e.id)).toEqual(['evt-ok-2']);

    await clearAgentTimelineEvents();
    expect(await db.agent_events.toArray()).toHaveLength(0);
  });
});
