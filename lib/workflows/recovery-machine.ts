import type { ClaimRecord, WorkflowStatus } from '@/types/drishti';

const ALLOWED_TRANSITIONS: Record<WorkflowStatus, WorkflowStatus[]> = {
  'Lost Reported': ['Searching', 'Potential Match', 'Analysis Failed', 'Closed'],
  Searching: ['Potential Match', 'Analysis Failed', 'Closed'],
  'Analysis Failed': ['Searching', 'Lost Reported', 'Closed'],
  'Potential Match': ['Ownership Verification', 'Match Dismissed', 'Closed'],
  'Ownership Verification': ['Claim Under Review', 'Claim Rejected'],
  'Claim Under Review': ['Claim Accepted', 'Claim Rejected'],
  'Claim Accepted': ['Handover Ready', 'Claim Rejected'],
  'Handover Ready': ['Awaiting Confirmation', 'Recovered', 'Claim Rejected'],
  'Awaiting Confirmation': ['Recovered', 'Claim Rejected'],
  Recovered: [],
  'Claim Rejected': ['Potential Match', 'Closed'],
  'Match Dismissed': ['Closed'],
  Closed: [],
};

export function canTransitionStatus(
  from: WorkflowStatus,
  to: WorkflowStatus
): boolean {
  return (ALLOWED_TRANSITIONS[from] ?? []).includes(to);
}

export function assertValidStatusTransition(
  from: WorkflowStatus,
  to: WorkflowStatus
): void {
  if (!canTransitionStatus(from, to)) {
    throw new Error(
      `Invalid workflow state transition from "${from}" to "${to}".`
    );
  }
}

export function hasConflictingAcceptedClaim(
  existingClaims: ClaimRecord[],
  targetClaim: ClaimRecord
): boolean {
  const blockingStatuses: WorkflowStatus[] = [
    'Claim Accepted',
    'Handover Ready',
    'Awaiting Confirmation',
    'Recovered',
  ];
  return existingClaims.some(
    (c) =>
      c.id !== targetClaim.id &&
      blockingStatuses.includes(c.status) &&
      (c.lostReportId === targetClaim.lostReportId ||
        c.foundReportId === targetClaim.foundReportId)
  );
}

export const MAX_HANDOVER_CODE_ATTEMPTS = 5;
export const HANDOVER_CODE_TTL_MS = 24 * 60 * 60 * 1000;

export function generateDemoConfirmationCode(): string {
  if (typeof globalThis.crypto === 'undefined' || !globalThis.crypto.getRandomValues) {
    throw new Error('Cryptographically secure randomness is required to issue handover codes.');
  }
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => alphabet[b % alphabet.length]!)
    .join('');
}

export function computeHandoverCodeExpiryIso(nowMs: number = Date.now()): string {
  return new Date(nowMs + HANDOVER_CODE_TTL_MS).toISOString();
}

export function isHandoverCodeExpired(
  expiresAtIso: string | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!expiresAtIso) return false;
  const expiryMs = Date.parse(expiresAtIso);
  if (Number.isNaN(expiryMs)) return false;
  return nowMs > expiryMs;
}

export function buildSafeHandoverInstructions(
  suggestedLocation: string,
  itemName: string,
  confirmationCode: string
): string {
  const safeLocation =
    suggestedLocation.trim() || 'Campus Central Security & Lost-and-Found Desk';
  return `Meet during staffed campus hours at "${safeLocation}". Verify "${itemName}" together and confirm the demonstration handover code (${confirmationCode}) in both portals before marking recovery complete.`;
}
