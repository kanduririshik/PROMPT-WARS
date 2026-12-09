'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Loader2,
  MapPin,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { AIDetectivePanel } from '@/components/AIDetectivePanel';
import { PortalReportForm } from '@/components/PortalReportForm';
import { PortalShell } from '@/components/PortalShell';
import { StatusBadge } from '@/components/StatusBadge';
import { StoredImagePreview } from '@/components/StoredImagePreview';
import {
  confirmPortalHandoverWorkflow,
  dismissMatchWorkflow,
  initiateOwnershipClaimWorkflow,
  rescanReportMatchesWorkflow,
  submitVerificationAnswersWorkflow,
} from '@/lib/agents/orchestrator';
import { rankMatches } from '@/lib/matching/engine';
import { getDb } from '@/lib/storage/db';
import {
  clearTabSession,
  getTabSession,
  quickLoginForPortal,
} from '@/lib/storage/session';
import { subscribeCrossTabEvents } from '@/lib/sync/cross-tab';
import {
  markAllNotificationsAsReadForPortal,
  markNotificationAsRead,
} from '@/lib/workflows/notifications';
import type {
  AgentEventRecord,
  ClaimRecord,
  LiveDetectiveSnapshot,
  MatchRecord,
  NotificationRecord,
  RecoveryRecord,
  ReportRecord,
  TabSession,
} from '@/types/drishti';

const DynamicMap = dynamic(
  () => import('@/components/LeafletMapClient').then((m) => m.LeafletMapClient),
  { ssr: false }
);

function OwnerPortalInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [session, setSession] = useState<TabSession | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [myLostReports, setMyLostReports] = useState<ReportRecord[]>([]);
  const [matches, setMatches] = useState<
    Array<{ match: MatchRecord; lost: ReportRecord; found: ReportRecord }>
  >([]);
  const [claims, setClaims] = useState<ClaimRecord[]>([]);
  const [recoveries, setRecoveries] = useState<RecoveryRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [agentEvents, setAgentEvents] = useState<AgentEventRecord[]>([]);

  const [detectiveSnapshot, setDetectiveSnapshot] =
    useState<LiveDetectiveSnapshot | null>(null);
  const [expandedMatchIds, setExpandedMatchIds] = useState<Set<string>>(new Set());
  const [busyMatchId, setBusyMatchId] = useState<string | null>(null);
  const [answersByClaim, setAnswersByClaim] = useState<
    Record<string, Record<string, string>>
  >({});
  const [submittingClaimId, setSubmittingClaimId] = useState<string | null>(null);
  const [handoverCodeByRec, setHandoverCodeByRec] = useState<Record<string, string>>({});
  const [busyRecoveryId, setBusyRecoveryId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [liveToast, setLiveToast] = useState<{ title: string; message: string } | null>(
    null
  );

  const refreshOwnerData = useCallback(async () => {
    const db = getDb();
    const [allReports, allMatches, allClaims, allRecoveries, allNotifs, allEvents] =
      await Promise.all([
        db.reports.toArray(),
        db.matches.toArray(),
        db.claims.toArray(),
        db.recovery_records.toArray(),
        db.notifications.toArray(),
        db.agent_events.toArray(),
      ]);

    const lostRows = allReports
      .filter((r) => r.type === 'lost')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const reportMap = new Map(allReports.map((r) => [r.id, r]));

    const enriched: Array<{ match: MatchRecord; lost: ReportRecord; found: ReportRecord }> =
      [];
    for (const m of allMatches) {
      if (m.status === 'dismissed') continue;
      const lost = reportMap.get(m.lostReportId);
      const found = reportMap.get(m.foundReportId);
      if (lost && found) {
        enriched.push({ match: m, lost, found });
      }
    }

    const ranked = rankMatches(
      enriched.map((e) => ({ ...e, breakdown: e.match.breakdown }))
    );

    setMyLostReports(lostRows);
    setMatches(ranked);
    setClaims(allClaims.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
    setRecoveries(
      allRecoveries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    );
    setNotifications(
      allNotifs
        .filter((n) => n.recipientPortal === 'owner')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    );
    setAgentEvents(
      allEvents.sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    );
  }, []);

  useEffect(() => {
    const auto = searchParams.get('autologin');
    let current = getTabSession();
    if (auto === 'user1') {
      current = quickLoginForPortal('owner');
    }
    const id = setTimeout(() => {
      setSession(current && current.portal === 'owner' ? current : null);
      setAuthChecked(true);
      if (current && current.portal === 'owner') {
        void refreshOwnerData();
      }
    }, 0);
    return () => clearTimeout(id);
  }, [searchParams, refreshOwnerData]);

  // Cross-tab BroadcastChannel + focus/visibility fallback listener
  useEffect(() => {
    if (!session) return;
    const unsubscribe = subscribeCrossTabEvents((msg) => {
      void refreshOwnerData();
      if (msg && msg.type === 'NOTIFICATION_CREATED' && msg.summary) {
        setLiveToast({
          title: msg.summary,
          message: 'New update received automatically from User 2 Portal.',
        });
      } else if (msg && msg.type === 'MATCH_CREATED' && msg.summary) {
        setLiveToast({
          title: 'Potential Match Found!',
          message: msg.summary,
        });
      } else if (msg && msg.type === 'HANDOVER_READY') {
        setLiveToast({
          title: 'Handover Ready!',
          message: msg.summary ?? 'Your claim was accepted for safe handover.',
        });
      }
    });
    return unsubscribe;
  }, [session, refreshOwnerData]);

  const handleLogout = () => {
    clearTabSession();
    setSession(null);
    router.push('/');
  };

  const toggleDetails = (matchId: string) => {
    setExpandedMatchIds((prev) => {
      const next = new Set(prev);
      if (next.has(matchId)) next.delete(matchId);
      else next.add(matchId);
      return next;
    });
  };

  const handleStartVerification = async (matchId: string) => {
    setErrorMsg(null);
    setBusyMatchId(matchId);
    try {
      await initiateOwnershipClaimWorkflow(matchId);
      await refreshOwnerData();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to start ownership verification.'
      );
    } finally {
      setBusyMatchId(null);
    }
  };

  const handleSubmitAnswers = async (claim: ClaimRecord) => {
    setErrorMsg(null);
    const map = answersByClaim[claim.id] ?? {};
    const formatted = claim.questions.map((q) => ({
      questionId: q.id,
      question: q.question,
      answer: (map[q.id] ?? '').trim(),
    }));
    if (formatted.some((a) => !a.answer)) {
      setErrorMsg('Please answer all ownership verification questions.');
      return;
    }

    setSubmittingClaimId(claim.id);
    try {
      await submitVerificationAnswersWorkflow(claim.id, formatted);
      await refreshOwnerData();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to assess verification answers.'
      );
    } finally {
      setSubmittingClaimId(null);
    }
  };

  const handleConfirmReceived = async (recoveryId: string) => {
    setErrorMsg(null);
    const code = handoverCodeByRec[recoveryId] ?? '';
    setBusyRecoveryId(recoveryId);
    try {
      await confirmPortalHandoverWorkflow({
        recoveryId,
        portal: 'owner',
        enteredCode: code,
      });
      await refreshOwnerData();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to confirm receipt.'
      );
    } finally {
      setBusyRecoveryId(null);
    }
  };

  if (!authChecked) {
    return <p className="p-8 text-sm text-[#4A453C]">Checking tab session...</p>;
  }

  if (!session) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F3EEE3] p-4">
        <div className="max-w-md w-full rounded-2xl border border-[#D8CFC0] bg-white p-6 shadow-sm space-y-4 text-center">
          <h1 className="text-xl font-bold text-[#111111]">
            User 1 Portal — Sign In Required
          </h1>
          <p className="text-sm text-[#4A453C]">
            Sign in to access User 1 Portal (<code>user1</code> / <code>demo123</code>).
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                const s = quickLoginForPortal('owner');
                setSession(s);
                void refreshOwnerData();
              }}
              className="rounded-xl bg-[#111111] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#2A2620]"
            >
              Quick Sign In as User 1
            </button>
            <Link
              href="/"
              className="rounded-xl border border-[#C9BFA9] bg-white px-4 py-2.5 text-sm font-semibold text-[#111111] hover:bg-[#FAF7F0]"
            >
              Back to Portal Selection
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <PortalShell
      portal="owner"
      session={session}
      unreadCount={unreadCount}
      liveToast={liveToast}
      onDismissToast={() => setLiveToast(null)}
      onLogout={handleLogout}
    >
      {/* Welcome Header */}
      <section className="rounded-2xl border border-[#D8CFC0] bg-white p-5 sm:p-6 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-[#111111]">
            Welcome User 1
          </span>
          <h1 className="text-2xl font-extrabold text-[#111111]">
            Find My Lost Item
          </h1>
          <p className="text-sm text-[#4A453C] mt-0.5">
            Report a missing belonging below. Drishti searches existing found items automatically and alerts you immediately in this tab if a matching found report is submitted in User 2.
          </p>
        </div>

        <div className="flex flex-wrap gap-3 text-xs">
          <div className="rounded-xl border border-[#D8CFC0] bg-[#FAF7F0] px-3.5 py-2 text-center">
            <p className="font-semibold text-[#111111]">My Lost Reports</p>
            <p className="text-lg font-extrabold text-[#111111]">
              {myLostReports.length}
            </p>
          </div>
          <div className="rounded-xl border border-[#D8CFC0] bg-[#FAF7F0] px-3.5 py-2 text-center">
            <p className="font-semibold text-[#111111]">Potential Matches</p>
            <p className="text-lg font-extrabold text-[#111111]">{matches.length}</p>
          </div>
        </div>
      </section>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900"
        >
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden={true} />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Report Lost Item Form + Live AI Detective */}
      <div className="space-y-5">
        <PortalReportForm
          portal="owner"
          onDetectiveSnapshot={setDetectiveSnapshot}
          onReportSubmitted={async () => {
            await refreshOwnerData();
          }}
        />

        <AIDetectivePanel
          snapshot={detectiveSnapshot}
          agentEvents={agentEvents}
          matchedPairs={matches.slice(0, 2).map((m) => ({
            match: m.match,
            counterpart: m.found,
          }))}
        />
      </div>

      {/* Potential Matches ("Potential Match Found!") */}
      <section aria-labelledby="owner-matches-heading" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 id="owner-matches-heading" className="text-xl font-bold text-[#111111]">
            Potential Matches
          </h2>
        </div>

        {matches.length === 0 ? (
          <div className="rounded-2xl border border-[#D8CFC0] bg-white p-6 text-center space-y-2">
            <Search className="mx-auto h-7 w-7 text-[#111111]" aria-hidden={true} />
            <p className="text-sm font-semibold text-[#111111]">
              {myLostReports.some((r) => r.status === 'Searching')
                ? 'Searching for your item — no compatible found report has matched yet.'
                : 'No potential matches yet.'}
            </p>
            <p className="text-xs text-[#4A453C]">
              Your active lost reports stay open in <code>DrishtiDB</code>. When User 2 reports a compatible found item in another tab, your match appears here automatically.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {matches.map(({ match, lost, found }) => {
              const b = match.breakdown;
              const isExpanded = expandedMatchIds.has(match.id);
              const existingClaim = claims.find((c) => c.matchId === match.id);

              return (
                <article
                  key={match.id}
                  className="rounded-2xl border-2 border-[#C9BFA9] bg-white p-5 sm:p-6 shadow-sm space-y-4 animate-fade-slide-up"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2DACB] pb-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="rounded-lg bg-[#111111] px-3 py-1 text-xs font-bold text-white">
                        {b.classification === 'strong_candidate'
                          ? 'Same Product Match!'
                          : 'Possible Match — Verify Ownership'}
                      </span>
                      <span className="text-lg font-extrabold text-[#111111]">
                        {b.match_score}% Similarity
                      </span>
                      <StatusBadge status={b.classification} />
                      {b.direct_comparison_used && (
                        <span className="rounded bg-[#FAF7F0] border border-[#D8CFC0] px-2 py-0.5 text-[11px] font-semibold text-[#111111]">
                          Gemini Photo-to-Photo Verified
                        </span>
                      )}
                    </div>
                    <StatusBadge status={lost.status} />
                  </div>

                  {/* Side-by-side Lost vs Found Photos */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="rounded-xl border border-[#D8CFC0] bg-[#FAF7F0] p-3.5 space-y-2">
                      <p className="text-xs font-bold uppercase tracking-wide text-[#4A453C]">
                        Your Lost Item
                      </p>
                      <StoredImagePreview
                        imageId={lost.imageId}
                        alt={`Your lost item: ${lost.itemName}`}
                        className="h-44 w-full object-contain rounded-lg border border-[#D8CFC0] bg-white"
                      />
                      <p className="font-bold text-[#111111]">{lost.itemName}</p>
                      <p className="text-xs text-[#4A453C]">
                        {lost.location} • {new Date(lost.occurredAt).toLocaleString()}
                      </p>
                    </div>

                    <div className="rounded-xl border border-[#D8CFC0] bg-[#FAF7F0] p-3.5 space-y-2">
                      <p className="text-xs font-bold uppercase tracking-wide text-[#111111]">
                        Found Item Reported by User 2
                      </p>
                      <StoredImagePreview
                        imageId={found.imageId}
                        alt={`Found item: ${found.itemName}`}
                        className="h-44 w-full object-contain rounded-lg border border-[#D8CFC0] bg-white"
                      />
                      <p className="font-bold text-[#111111]">{found.itemName}</p>
                      <p className="text-xs text-[#4A453C]">
                        <MapPin className="inline h-3.5 w-3.5 text-[#111111] mr-1" aria-hidden={true} />
                        {found.location} • {new Date(found.occurredAt).toLocaleString()}
                      </p>
                      {b.distance_meters !== null && (
                        <p className="text-xs font-semibold text-[#111111]">
                          Calculated Haversine distance: ~
                          {b.distance_meters < 1000
                            ? `${b.distance_meters} m`
                            : `${(b.distance_meters / 1000).toFixed(2)} km`}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Compatibility Summary Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center text-xs">
                    {[
                      { label: 'Visual (40%)', v: b.visual_score },
                      { label: 'Description (30%)', v: b.description_score },
                      { label: 'Location (15%)', v: b.location_score },
                      { label: 'Timestamp (15%)', v: b.timestamp_score },
                    ].map((s) => (
                      <div
                        key={s.label}
                        className="rounded-lg border border-[#D8CFC0] bg-[#FAF7F0] p-2"
                      >
                        <p className="font-semibold text-[#4A453C]">{s.label}</p>
                        <p className="text-sm font-bold text-[#111111]">
                          {s.v !== null ? `${s.v}%` : 'N/A'}
                        </p>
                      </div>
                    ))}
                  </div>

                  {isExpanded && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs pt-2">
                      <div className="rounded-lg border border-[#D8CFC0] bg-[#FAF7F0] p-3">
                        <p className="font-bold text-[#111111] mb-1">Visual &amp; Context Similarities</p>
                        <ul className="list-disc pl-4 space-y-1 text-[#111111]">
                          {b.similarities.map((s, i) => (
                            <li key={i}>{s}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="rounded-lg border border-red-200 bg-red-50 p-3">
                        <p className="font-bold text-red-900 mb-1">Contradictions</p>
                        <p className="text-red-900">
                          {b.contradictions.length > 0
                            ? b.contradictions.join('; ')
                            : 'None detected'}
                        </p>
                      </div>
                      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                        <p className="font-bold text-amber-900 mb-1">Uncertainties</p>
                        <ul className="list-disc pl-4 space-y-1 text-amber-900">
                          {b.uncertainties.length > 0 ? (
                            b.uncertainties.map((u, i) => <li key={i}>{u}</li>)
                          ) : (
                            <li>None reported</li>
                          )}
                        </ul>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[#D8CFC0]">
                    <button
                      type="button"
                      onClick={() => toggleDetails(match.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#C9BFA9] bg-white px-3.5 py-2 text-xs font-semibold text-[#111111] hover:bg-[#FAF7F0]"
                    >
                      {isExpanded ? (
                        <ChevronUp className="h-4 w-4" aria-hidden={true} />
                      ) : (
                        <ChevronDown className="h-4 w-4" aria-hidden={true} />
                      )}
                      <span>{isExpanded ? 'Hide Details' : 'View Details'}</span>
                    </button>

                    {!existingClaim || existingClaim.status === 'Claim Rejected' ? (
                      <>
                        <button
                          type="button"
                          disabled={busyMatchId === match.id}
                          onClick={() => void handleStartVerification(match.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#111111] px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-[#2A2620] disabled:opacity-60"
                        >
                          {busyMatchId === match.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden={true} />
                          ) : (
                            <ShieldCheck className="h-4 w-4" aria-hidden={true} />
                          )}
                          <span>This May Be My Item</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await dismissMatchWorkflow(match.id);
                            await refreshOwnerData();
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#C9BFA9] bg-white px-3.5 py-2 text-xs font-semibold text-[#4A453C] hover:bg-red-50 hover:text-red-800"
                        >
                          <XCircle className="h-4 w-4" aria-hidden={true} />
                          <span>Not My Item</span>
                        </button>
                      </>
                    ) : (
                      <span className="text-xs font-semibold text-[#111111]">
                        Verification started — see Ownership Verification &amp; Recovery below.
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Ownership Verification & Recovery Tracking */}
      {claims.length > 0 && (
        <section aria-labelledby="owner-verification-heading" className="space-y-4">
          <h2 id="owner-verification-heading" className="text-xl font-bold text-[#111111]">
            Ownership Verification &amp; Recovery Tracking
          </h2>
          <div className="space-y-4">
            {claims.map((claim) => {
              const rec = recoveries.find((r) => r.claimId === claim.id);
              const canSubmit =
                !claim.requiresHumanReviewOnly &&
                claim.questions.length > 0 &&
                claim.attemptCount < claim.maxAttempts &&
                claim.status === 'Ownership Verification';

              return (
                <article
                  key={claim.id}
                  className="rounded-2xl border border-[#D8CFC0] bg-white p-5 sm:p-6 shadow-xs space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D8CFC0] pb-3">
                    <div>
                      <h3 className="text-base font-bold text-[#111111]">
                        Ownership Claim <code>{claim.id.slice(0, 14)}</code>
                      </h3>
                      <p className="text-xs text-[#4A453C]">
                        Verification attempts: {claim.attemptCount}/{claim.maxAttempts}
                      </p>
                    </div>
                    <StatusBadge status={rec?.status ?? claim.status} />
                  </div>

                  {claim.requiresHumanReviewOnly ? (
                    <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                      Finder private evidence requires direct review in User 2 Portal.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {claim.questions.map((q, idx) => (
                        <div key={q.id} className="space-y-1">
                          <label
                            htmlFor={`owner-q-${claim.id}-${q.id}`}
                            className="block text-sm font-semibold text-[#111111]"
                          >
                            {idx + 1}. {q.question}
                          </label>
                          <input
                            id={`owner-q-${claim.id}-${q.id}`}
                            type="text"
                            disabled={!canSubmit || submittingClaimId === claim.id}
                            value={
                              answersByClaim[claim.id]?.[q.id] ??
                              claim.answers.find((a) => a.questionId === q.id)?.answer ??
                              ''
                            }
                            onChange={(e) =>
                              setAnswersByClaim((prev) => ({
                                ...prev,
                                [claim.id]: {
                                  ...(prev[claim.id] ?? {}),
                                  [q.id]: e.target.value,
                                },
                              }))
                            }
                            placeholder="Enter your answer..."
                            className="w-full rounded-lg border border-[#C9BFA9] bg-white px-3 py-2 text-sm text-[#111111] disabled:bg-slate-100"
                          />
                        </div>
                      ))}

                      {canSubmit && (
                        <button
                          type="button"
                          disabled={submittingClaimId === claim.id}
                          onClick={() => void handleSubmitAnswers(claim)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#111111] px-4 py-2 text-sm font-bold text-white hover:bg-[#2A2620] disabled:opacity-60"
                        >
                          {submittingClaimId === claim.id && (
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden={true} />
                          )}
                          <span>Submit Verification Answers</span>
                        </button>
                      )}
                    </div>
                  )}

                  {claim.assessment && (
                    <div className="rounded-xl border border-[#D8CFC0] bg-[#FAF7F0] p-3.5 space-y-1.5 text-sm">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-[#111111]">
                          Gemini Evidence Assessment:
                        </span>
                        <StatusBadge status={claim.assessment.assessment} />
                      </div>
                      <p className="text-xs text-[#4A453C]">
                        {claim.assessment.public_summary}
                      </p>
                    </div>
                  )}

                  {rec && (
                    <div className="rounded-xl border border-[#C9BFA9] bg-[#FAF7F0] p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-bold text-[#111111]">
                          Safe Handover Details ({rec.handoverLocation})
                        </p>
                        <span className="rounded bg-white border border-[#C9BFA9] px-2.5 py-1 text-xs font-mono font-bold text-[#111111]">
                          Handover Code: {rec.confirmationCode}
                        </span>
                      </div>

                      {rec.handoverCoordinates && (
                        <div className="space-y-2">
                          <DynamicMap
                            latitude={rec.handoverCoordinates.latitude}
                            longitude={rec.handoverCoordinates.longitude}
                            label={rec.handoverLocation}
                          />
                          <a
                            href={`https://www.openstreetmap.org/directions?to=${rec.handoverCoordinates.latitude}%2C${rec.handoverCoordinates.longitude}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-bold text-[#111111] hover:underline"
                          >
                            <span>Open Directions</span>
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden={true} />
                          </a>
                        </div>
                      )}

                      {rec.status !== 'Recovered' && !rec.ownerConfirmed && (
                        <div className="flex flex-wrap items-end gap-2.5 pt-1">
                          <div>
                            <label
                              htmlFor={`owner-code-${rec.id}`}
                              className="block text-xs font-semibold text-[#111111] mb-1"
                            >
                              Enter Handover Confirmation Code
                            </label>
                            <input
                              id={`owner-code-${rec.id}`}
                              type="text"
                              value={handoverCodeByRec[rec.id] ?? ''}
                              onChange={(e) =>
                                setHandoverCodeByRec((prev) => ({
                                  ...prev,
                                  [rec.id]: e.target.value,
                                }))
                              }
                              placeholder={rec.confirmationCode}
                              className="rounded-lg border border-[#C9BFA9] bg-white px-3 py-1.5 text-sm font-mono uppercase text-[#111111]"
                            />
                          </div>
                          <button
                            type="button"
                            disabled={busyRecoveryId === rec.id}
                            onClick={() => void handleConfirmReceived(rec.id)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#111111] px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-[#2A2620]"
                          >
                            <CheckCircle2 className="h-4 w-4" aria-hidden={true} />
                            <span>Confirm Item Received</span>
                          </button>
                        </div>
                      )}

                      {rec.ownerConfirmed && rec.status !== 'Recovered' && (
                        <p className="text-xs font-semibold text-amber-900">
                          Owner receipt confirmed — awaiting User 2 confirmation of handover.
                        </p>
                      )}

                      <ul className="text-xs text-[#4A453C] space-y-0.5 pt-2 border-t border-[#D8CFC0]">
                        {rec.history.map((h, i) => (
                          <li key={i}>
                            {new Date(h.timestamp).toLocaleTimeString()} —{' '}
                            <strong>{h.toStatus}</strong> ({h.actorLabel}): {h.note}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* My Lost Reports + Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl border border-[#D8CFC0] bg-white p-5 shadow-xs space-y-3">
          <h2 className="text-base font-bold text-[#111111]">My Lost Reports</h2>
          {myLostReports.length === 0 ? (
            <p className="text-xs text-[#4A453C]">No lost-item reports submitted yet.</p>
          ) : (
            <ul className="divide-y divide-slate-200">
              {myLostReports.map((r) => (
                <li key={r.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <StoredImagePreview
                      imageId={r.imageId}
                      alt={r.itemName}
                      className="h-12 w-12 rounded-lg object-cover border border-[#D8CFC0] shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#111111] truncate">
                        {r.itemName}
                      </p>
                      <p className="text-xs text-[#4A453C] truncate">
                        {r.status === 'Searching'
                          ? 'Searching for your item...'
                          : `${r.category} • ${r.location}`}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Link
                      href={`/analysis?reportId=${r.id}&from=owner`}
                      className="rounded-lg border border-[#C9BFA9] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#111111] hover:bg-[#FAF7F0]"
                    >
                      AI Analysis
                    </Link>
                    {r.status !== 'Recovered' && (
                      <button
                        type="button"
                        onClick={async () => {
                          setErrorMsg(null);
                          try {
                            await rescanReportMatchesWorkflow(r.id, setDetectiveSnapshot);
                            await refreshOwnerData();
                          } catch (err) {
                            setErrorMsg(
                              err instanceof Error ? err.message : 'Unable to compare photos.'
                            );
                          }
                        }}
                        className="rounded-lg border border-[#C9BFA9] bg-[#FAF7F0] px-2.5 py-1 text-[11px] font-semibold text-[#111111] hover:bg-[#EAE2D3]"
                      >
                        Compare Photos
                      </button>
                    )}
                    <StatusBadge status={r.status} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section
          id="portal-notifications"
          className="rounded-2xl border border-[#D8CFC0] bg-white p-5 shadow-xs space-y-3"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-[#111111]" aria-hidden={true} />
              <h2 className="text-base font-bold text-[#111111]">
                Owner Notifications
              </h2>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={async () => {
                  await markAllNotificationsAsReadForPortal('owner');
                  await refreshOwnerData();
                }}
                className="text-xs font-semibold text-[#111111] hover:underline"
              >
                Mark all read
              </button>
            )}
          </div>
          {notifications.length === 0 ? (
            <p className="text-xs text-[#4A453C]">
              No notifications yet. You will be alerted automatically when a matching found report is submitted.
            </p>
          ) : (
            <ul className="space-y-2">
              {notifications.map((n) => (
                <li
                  key={n.id}
                  className={`rounded-xl border p-3 text-xs flex items-start justify-between gap-2 ${
                    n.read
                      ? 'border-[#D8CFC0] bg-[#FAF7F0]'
                      : 'border-[#C9BFA9] bg-[#FAF7F0]'
                  }`}
                >
                  <div className="space-y-0.5">
                    <p className="font-bold text-[#111111]">{n.title}</p>
                    <p className="text-[#4A453C]">{n.message}</p>
                  </div>
                  {!n.read && (
                    <button
                      type="button"
                      onClick={async () => {
                        await markNotificationAsRead(n.id);
                        await refreshOwnerData();
                      }}
                      className="text-[11px] font-semibold text-[#111111] hover:underline shrink-0"
                    >
                      Mark read
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </PortalShell>
  );
}

export default function OwnerPortalPage() {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-[#4A453C]">Loading User 1 Portal...</p>}>
      <OwnerPortalInner />
    </Suspense>
  );
}
