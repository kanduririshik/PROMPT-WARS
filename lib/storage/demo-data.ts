import { DEFAULT_MATCHING_CONFIG, scoreCandidatePair } from '@/lib/matching/engine';
import { getDb, getPortalParticipantId } from '@/lib/storage/db';
import { broadcastDrishtiEvent } from '@/lib/sync/cross-tab';
import { createNotificationIfUnique } from '@/lib/workflows/notifications';
import type { AgentEventRecord, MatchRecord, ReportRecord } from '@/types/drishti';

/**
 * Loads clearly labeled synthetic sample reports into DrishtiDB so judges
 * can optionally preview a populated two-portal match or test immediately.
 */
export async function loadSyntheticDemoData(): Promise<void> {
  const db = getDb();
  const existing = await db.reports.get('demo-lost-earbuds');
  if (existing) return;

  const now = Date.now();
  const twoHoursAgo = new Date(now - 2 * 60 * 60 * 1000).toISOString();
  const oneHourAgo = new Date(now - 1 * 60 * 60 * 1000).toISOString();
  const createdAt = new Date(now).toISOString();

  const demoLost: ReportRecord = {
    id: 'demo-lost-earbuds',
    submissionKey: 'demo-lost-earbuds-key',
    participantId: getPortalParticipantId('owner'),
    portal: 'owner',
    type: 'lost',
    itemName: 'Matte Black Wireless Earbuds Case',
    category: 'Electronics Accessories',
    description:
      '[Synthetic Sample] Matte black wireless earbud charging case with a small scuff mark on the front-right corner.',
    primaryColor: 'Black',
    brand: null,
    location: 'Campus Library 2nd Floor',
    coordinates: null,
    occurredAt: twoHoursAgo,
    distinctiveCharacteristics: ['scuff mark on right corner', 'hinged matte lid'],
    privateOwnershipInfo: 'Inside lid has faint silver initials R.K.',
    privateDistinguishingEvidence: null,
    suggestedHandoverLocation: null,
    handoverCoordinates: null,
    imageId: null,
    imageHash: null,
    aiAnalysis: null,
    provenance: { aiDetectedFields: [], userCorrectedFields: ['itemName', 'category', 'primaryColor'] },
    status: 'Potential Match',
    isSyntheticDemo: true,
    createdAt,
    updatedAt: createdAt,
  };

  const demoFound: ReportRecord = {
    id: 'demo-found-earbuds',
    submissionKey: 'demo-found-earbuds-key',
    participantId: getPortalParticipantId('finder'),
    portal: 'finder',
    type: 'found',
    itemName: 'Black Earbud Charging Case',
    category: 'Electronics',
    description:
      '[Synthetic Sample] Found a matte black wireless earbuds charging case with a scratch near the front-right seam.',
    primaryColor: 'Black',
    brand: null,
    location: 'Library Entrance Desk',
    coordinates: null,
    occurredAt: oneHourAgo,
    distinctiveCharacteristics: ['scratch on front right seam', 'matte finish'],
    privateOwnershipInfo: null,
    privateDistinguishingEvidence:
      'There is a small scuff on the front-right corner and faint initials R.K. inside the lid.',
    suggestedHandoverLocation: 'Campus Security & Library Help Desk',
    handoverCoordinates: null,
    imageId: null,
    imageHash: null,
    aiAnalysis: null,
    provenance: { aiDetectedFields: [], userCorrectedFields: ['itemName', 'category', 'primaryColor'] },
    status: 'Potential Match',
    isSyntheticDemo: true,
    createdAt,
    updatedAt: createdAt,
  };

  const breakdown = scoreCandidatePair(
    demoLost,
    demoFound,
    null,
    DEFAULT_MATCHING_CONFIG
  );

  const demoMatch: MatchRecord = {
    id: 'demo-match-earbuds',
    lostReportId: demoLost.id,
    foundReportId: demoFound.id,
    status: 'active',
    breakdown,
    createdAt,
    updatedAt: createdAt,
  };

  const demoEvent: AgentEventRecord = {
    id: 'demo-evt-match',
    workflowId: 'wf-demo-seed',
    agentId: 'matching_agent',
    agentName: 'Matching Detective Agent',
    agentPurpose:
      'Search active opposite-type reports, compare photographs, and calculate ranked matching scores.',
    poweredBy: 'Deterministic Workflow',
    taskSummary: '[Synthetic Sample] Evaluated sample reports for optional onboarding preview.',
    status: 'Completed',
    startedAt: createdAt,
    completedAt: createdAt,
    durationMs: 4,
    sanitizedOutputSummary: `Matched sample earbuds reports (${breakdown.match_score}/100).`,
  };

  await db.transaction(
    'rw',
    [db.reports, db.matches, db.agent_events],
    async () => {
      await db.reports.put(demoLost);
      await db.reports.put(demoFound);
      await db.matches.put(demoMatch);
      await db.agent_events.put(demoEvent);
    }
  );

  await createNotificationIfUnique({
    dedupeKey: 'demo:match:earbuds',
    recipientPortal: 'owner',
    eventType: 'potential_match_identified',
    title: 'Drishti found a potential match! (Sample)',
    message: `Score ${breakdown.match_score}/100 for Matte Black Wireless Earbuds Case. Click to inspect and verify ownership.`,
    relatedId: demoMatch.id,
  });

  broadcastDrishtiEvent('MATCH_CREATED', demoMatch.id, 'Loaded synthetic demo match');
}
