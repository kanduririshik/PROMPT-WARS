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

export function generateDemoConfirmationCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 6; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes)
    .map((b) => alphabet[b % alphabet.length]!)
    .join('');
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
