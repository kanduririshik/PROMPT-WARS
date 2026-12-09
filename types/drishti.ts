export type PortalType = 'owner' | 'finder';

export type DemoUsername = 'user1' | 'user2';

export interface TabSession {
  portal: PortalType;
  username: DemoUsername;
  displayName: string;
  loggedInAt: string;
}

export type ReportType = 'lost' | 'found';

export type WorkflowStatus =
  | 'Lost Reported'
  | 'Searching'
  | 'Potential Match'
  | 'Ownership Verification'
  | 'Claim Under Review'
  | 'Claim Accepted'
  | 'Handover Ready'
  | 'Awaiting Confirmation'
  | 'Recovered'
  | 'Analysis Failed'
  | 'Claim Rejected'
  | 'Match Dismissed'
  | 'Closed';

export interface GeoCoordinates {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  capturedAt: string;
}

export interface GeminiVisionResult {
  item_detected: boolean;
  item_name: string | null;
  category: string | null;
  brand: string | null;
  colors: string[];
  material: string | null;
  shape: string | null;
  distinctive_features: string[];
  visible_damage: string[];
  description: string;
  uncertainties: string[];
  multiple_items_detected: boolean;
}

export interface DirectImageComparisonResult {
  visual_compatibility: number; // 0 to 1
  same_item_type: boolean;
  similarities: string[];
  differences: string[];
  distinctive_feature_matches: string[];
  critical_contradictions: string[];
  uncertainties: string[];
  explanation: string;
}

export interface StoredImageRecord {
  id: string;
  hash: string;
  blob: Blob;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  width: number;
  height: number;
  sizeBytes: number;
  createdAt: string;
}

export interface ImageAnalysisCacheRecord {
  imageHash: string;
  result: GeminiVisionResult;
  model: string;
  schemaVersion?: string;
  analyzedAt: string;
}

export interface ReportFieldProvenance {
  aiDetectedFields: string[];
  userCorrectedFields: string[];
}

export interface ReportRecord {
  id: string;
  submissionKey: string;
  participantId: string;
  portal: PortalType;
  type: ReportType;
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
  privateDistinguishingEvidence: string | null;
  suggestedHandoverLocation: string | null;
  handoverCoordinates: GeoCoordinates | null;
  imageId: string | null;
  imageHash: string | null;
  aiAnalysis: GeminiVisionResult | null;
  provenance: ReportFieldProvenance;
  status: WorkflowStatus;
  matchLockKey?: string | null;
  isSyntheticDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type MatchClassification =
  | 'strong_candidate'
  | 'possible_candidate'
  | 'insufficient_match';

export interface MatchScoreBreakdown {
  match_score: number;
  visual_score: number | null;
  description_score: number | null;
  location_score: number | null;
  timestamp_score: number | null;
  distance_meters: number | null;
  evidence_coverage: number;
  similarities: string[];
  contradictions: string[];
  uncertainties: string[];
  explanation: string;
  classification: MatchClassification;
  direct_comparison_used?: boolean;
}

export interface MatchRecord {
  id: string;
  lostReportId: string;
  foundReportId: string;
  status: 'active' | 'claimed' | 'dismissed' | 'recovered';
  breakdown: MatchScoreBreakdown;
  createdAt: string;
  updatedAt: string;
}

export type VerificationAssessmentStatus =
  | 'supported'
  | 'unsupported'
  | 'inconclusive';

export interface VerificationQuestion {
  id: string;
  question: string;
}

export interface VerificationAnswer {
  questionId: string;
  question: string;
  answer: string;
}

export interface OwnershipAssessmentResult {
  assessment: VerificationAssessmentStatus;
  public_summary: string;
  contradictions_detected: boolean;
  requires_reviewer_assessment: boolean;
}

export interface ClaimRecord {
  id: string;
  matchId: string;
  lostReportId: string;
  foundReportId: string;
  claimantParticipantId: string;
  status: WorkflowStatus;
  questions: VerificationQuestion[];
  requiresHumanReviewOnly: boolean;
  answers: VerificationAnswer[];
  assessment: OwnershipAssessmentResult | null;
  attemptCount: number;
  maxAttempts: number;
  reviewerDecision: 'accepted' | 'rejected' | null;
  reviewerReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export type NotificationEventType =
  | 'potential_match_identified'
  | 'ownership_claim_initiated'
  | 'verification_completed'
  | 'claim_accepted'
  | 'claim_rejected'
  | 'handover_ready'
  | 'item_recovered';

export interface NotificationRecord {
  id: string;
  dedupeKey: string;
  recipientPortal: PortalType;
  recipientParticipantId: string;
  eventType: NotificationEventType;
  title: string;
  message: string;
  relatedId: string;
  read: boolean;
  createdAt: string;
}

export type AgentIdentifier =
  | 'vision_agent'
  | 'context_agent'
  | 'matching_agent'
  | 'notification_agent'
  | 'verification_agent'
  | 'recovery_agent';

export type AgentExecutionStatus =
  | 'Pending'
  | 'Running'
  | 'Completed'
  | 'Failed'
  | 'Requires Review';

export interface AgentEventRecord {
  id: string;
  workflowId: string;
  agentId: AgentIdentifier;
  agentName: string;
  agentPurpose: string;
  poweredBy: 'Google Gemini API' | 'Deterministic Workflow' | 'Hybrid Gemini + Deterministic';
  taskSummary: string;
  status: AgentExecutionStatus;
  startedAt: string;
  completedAt: string | null;
  durationMs: number | null;
  sanitizedOutputSummary: string;
}

export interface RecoveryRecord {
  id: string;
  claimId: string;
  matchId: string;
  lostReportId: string;
  foundReportId: string;
  status: WorkflowStatus;
  handoverLocation: string;
  handoverCoordinates: GeoCoordinates | null;
  handoverLocationConfirmed: boolean;
  confirmationCode: string;
  handoverCodeExpiresAt?: string;
  codeAttemptCount?: number;
  maxCodeAttempts?: number;
  ownerConfirmed: boolean;
  finderConfirmed: boolean;
  reviewerNotes: string | null;
  history: Array<{
    fromStatus: WorkflowStatus | null;
    toStatus: WorkflowStatus;
    actorLabel: string;
    note: string;
    timestamp: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export type CrossTabEventType =
  | 'LOST_REPORT_CREATED'
  | 'FOUND_REPORT_CREATED'
  | 'AI_ANALYSIS_STARTED'
  | 'AI_ANALYSIS_COMPLETED'
  | 'AI_ANALYSIS_FAILED'
  | 'MATCH_CREATED'
  | 'NOTIFICATION_CREATED'
  | 'CLAIM_SUBMITTED'
  | 'VERIFICATION_COMPLETED'
  | 'HANDOVER_READY'
  | 'RECOVERY_COMPLETED';

export interface CrossTabSyncMessage {
  type: CrossTabEventType;
  sourceTabId: string;
  relatedId?: string;
  summary?: string;
  timestamp: string;
}

export type DetectiveStepState =
  | 'Waiting for input'
  | 'Analysing image'
  | 'Extracting visual characteristics'
  | 'Searching existing reports'
  | 'Comparing compatible candidates'
  | 'Calculating similarity'
  | 'Sending match notification'
  | 'Completed'
  | 'No compatible match'
  | 'Processing failed';

export type ProductComparisonVerdict =
  | 'same_product'
  | 'possible_match'
  | 'wrong_product';

export interface EvaluatedCandidateSummary {
  lostReportId: string;
  foundReportId: string;
  counterpartName: string;
  counterpartLocation: string;
  counterpartImageId: string | null;
  verdict: ProductComparisonVerdict;
  matchScore: number;
  classification: MatchClassification;
  sameItemType: boolean | null;
  explanation: string;
  similarities: string[];
  contradictions: string[];
  uncertainties: string[];
  directComparisonUsed: boolean;
}

export interface LiveDetectiveSnapshot {
  workflowId: string;
  step: DetectiveStepState;
  imageId: string | null;
  previewUrl?: string | null;
  candidatesChecked: number;
  matchesCreated: number;
  notificationSent: boolean;
  errorMessage: string | null;
  startedAt: string;
  completedAt: string | null;
  durationMs: number | null;
  analysis: GeminiVisionResult | null;
  evaluatedCandidates?: EvaluatedCandidateSummary[];
}
