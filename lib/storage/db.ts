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

export function getPortalParticipantId(portal: PortalType): string {
  return portal === 'owner' ? 'user1' : 'user2';
}
