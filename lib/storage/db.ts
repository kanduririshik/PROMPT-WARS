import Dexie, { type Table } from 'dexie';
import type {
  AgentEventRecord,
  ClaimRecord,
  ImageAnalysisCacheRecord,
  MatchRecord,
  NotificationRecord,
  PortalType,
  RecoveryRecord,
  ReportRecord,
  StoredImageRecord,
} from '@/types/drishti';

export class DrishtiDatabase extends Dexie {
  reports!: Table<ReportRecord, string>;
  images!: Table<StoredImageRecord, string>;
  image_analysis!: Table<ImageAnalysisCacheRecord, string>;
  matches!: Table<MatchRecord, string>;
  claims!: Table<ClaimRecord, string>;
  notifications!: Table<NotificationRecord, string>;
  agent_events!: Table<AgentEventRecord, string>;
  recovery_records!: Table<RecoveryRecord, string>;

  constructor() {
    super('DrishtiDB');
    this.version(1).stores({
      lost_reports: 'id, submissionKey, participantId, category, status, occurredAt, createdAt',
      found_reports: 'id, submissionKey, participantId, category, status, occurredAt, createdAt',
      images: 'id, hash, createdAt',
      image_analysis: 'imageHash, analyzedAt',
      matches: 'id, lostReportId, foundReportId, status, createdAt',
      claims: 'id, matchId, lostReportId, foundReportId, status, createdAt',
      notifications: 'id, dedupeKey, recipientRole, recipientParticipantId, read, createdAt',
      agent_events: 'id, workflowId, agentId, status, startedAt',
      recovery_records: 'id, claimId, matchId, lostReportId, foundReportId, status, updatedAt',
    });

    this.version(2).stores({
      lost_reports: null,
      found_reports: null,
      reports: 'id, submissionKey, type, portal, participantId, category, status, occurredAt, createdAt',
      images: 'id, hash, createdAt',
      image_analysis: 'imageHash, analyzedAt',
      matches: 'id, lostReportId, foundReportId, status, createdAt',
      claims: 'id, matchId, lostReportId, foundReportId, status, createdAt',
      notifications: 'id, dedupeKey, recipientPortal, recipientParticipantId, read, createdAt',
      agent_events: 'id, workflowId, agentId, status, startedAt',
      recovery_records: 'id, claimId, matchId, lostReportId, foundReportId, status, updatedAt',
    });
  }
}

let dbInstance: DrishtiDatabase | null = null;

export function getDb(): DrishtiDatabase {
  if (!dbInstance) {
    dbInstance = new DrishtiDatabase();
  }
  return dbInstance;
}

export function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String(err.name) : '';
  return (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED'
  );
}

export async function clearAllDrishtiData(): Promise<void> {
  const db = getDb();
  await db.transaction(
    'rw',
    [
      db.reports,
      db.images,
      db.image_analysis,
      db.matches,
      db.claims,
      db.notifications,
      db.agent_events,
      db.recovery_records,
    ],
    async () => {
      await Promise.all([
        db.reports.clear(),
        db.images.clear(),
        db.image_analysis.clear(),
        db.matches.clear(),
        db.claims.clear(),
        db.notifications.clear(),
        db.agent_events.clear(),
        db.recovery_records.clear(),
      ]);
    }
  );
}

export function isStaleUnconfiguredAgentEvent(evt: AgentEventRecord): boolean {
  return (
    evt.status === 'Failed' &&
    /missing GEMINI_API_KEY|not configured on this server/i.test(
      evt.sanitizedOutputSummary
    )
  );
}

let cachedHealthAiConfigured: Promise<boolean> | null = null;

async function isServerAiConfigured(): Promise<boolean> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return false;
  }
  if (!cachedHealthAiConfigured) {
    cachedHealthAiConfigured = (async () => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);
      try {
        const res = await fetch('/api/health', {
          method: 'GET',
          signal: controller.signal,
        });
        if (!res.ok) return false;
        const json = (await res.json()) as {
          ok?: boolean;
          data?: { aiConfigured?: boolean };
        };
        return Boolean(json?.ok && json?.data?.aiConfigured);
      } catch {
        return false;
      } finally {
        clearTimeout(timeoutId);
      }
    })();
  }
  const configured = await cachedHealthAiConfigured;
  if (!configured) {
    cachedHealthAiConfigured = null;
  }
  return configured;
}

export async function purgeStaleUnconfiguredAgentEvents(): Promise<AgentEventRecord[]> {
  const db = getDb();
  const allEvents = await db.agent_events.toArray();
  const staleEvents = allEvents.filter(isStaleUnconfiguredAgentEvent);

  if (staleEvents.length === 0) {
    return allEvents.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }

  const hasSuccessfulVision = allEvents.some(
    (evt) =>
      evt.agentId === 'vision_agent' &&
      (evt.status === 'Completed' || evt.status === 'Requires Review')
  );

  const shouldPurge = hasSuccessfulVision || (await isServerAiConfigured());
  if (!shouldPurge) {
    return allEvents.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }

  const staleIds = staleEvents.map((evt) => evt.id);
  await db.agent_events.bulkDelete(staleIds);
  const staleSet = new Set(staleIds);
  return allEvents
    .filter((evt) => !staleSet.has(evt.id))
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export async function clearAgentTimelineEvents(): Promise<void> {
  const db = getDb();
  await db.agent_events.clear();
}

export function getPortalParticipantId(portal: PortalType): string {
  return portal === 'owner' ? 'user1' : 'user2';
}
