'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  ExternalLink,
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
  processFinderClaimDecisionWorkflow,
  rescanReportMatchesWorkflow,
} from '@/lib/agents/orchestrator';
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

function FinderPortalInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [session, setSession] = useState<TabSession | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [myFoundReports, setMyFoundReports] = useState<ReportRecord[]>([]);
  const [matchedLostPairs, setMatchedLostPairs] = useState<
    Array<{ match: MatchRecord; counterpart: ReportRecord }>
  >([]);
  const [claims, setClaims] = useState<
    Array<{ claim: ClaimRecord; found: ReportRecord | undefined }>
  >([]);
  const [recoveries, setRecoveries] = useState<RecoveryRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [agentEvents, setAgentEvents] = useState<AgentEventRecord[]>([]);

  const [detectiveSnapshot, setDetectiveSnapshot] =
    useState<LiveDetectiveSnapshot | null>(null);
  const [decisionReasons, setDecisionReasons] = useState<Record<string, string>>({});
  const [handoverLocOverrides, setHandoverLocOverrides] = useState<
    Record<string, string>
  >({});
  const [handoverCodeByRec, setHandoverCodeByRec] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [liveToast, setLiveToast] = useState<{ title: string; message: string } | null>(
    null
  );

  const refreshFinderData = useCallback(async () => {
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

    const foundRows = allReports
      .filter((r) => r.type === 'found')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const reportMap = new Map(allReports.map((r) => [r.id, r]));

    const pairs: Array<{ match: MatchRecord; counterpart: ReportRecord }> = [];
    for (const m of allMatches) {
      if (m.status === 'dismissed') continue;
      const lost = reportMap.get(m.lostReportId);
      if (lost) {
        pairs.push({ match: m, counterpart: lost });
      }
    }

    setMyFoundReports(foundRows);
    setMatchedLostPairs(pairs);
    setClaims(
      allClaims
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map((claim) => ({ claim, found: reportMap.get(claim.foundReportId) }))
    );
    setRecoveries(
      allRecoveries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    );
    setNotifications(
      allNotifs
        .filter((n) => n.recipientPortal === 'finder')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    );
    setAgentEvents(
      allEvents.sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    );
  }, []);

  useEffect(() => {
    const auto = searchParams.get('autologin');
    let current = getTabSession();
    if (auto === 'user2') {
      current = quickLoginForPortal('finder');
    }
    const id = setTimeout(() => {
      setSession(current && current.portal === 'finder' ? current : null);
      setAuthChecked(true);
      if (current && current.portal === 'finder') {
        void refreshFinderData();
      }
    }, 0);
    return () => clearTimeout(id);
  }, [searchParams, refreshFinderData]);

  useEffect(() => {
    if (!session) return;
    const unsubscribe = subscribeCrossTabEvents((msg) => {
      void refreshFinderData();
      if (msg && msg.type === 'CLAIM_SUBMITTED') {
        setLiveToast({
          title: 'New Ownership Claim',
          message: msg.summary ?? 'User 1 initiated ownership verification.',
        });
      } else if (msg && msg.type === 'VERIFICATION_COMPLETED') {
        setLiveToast({
          title: 'Verification Answers Ready',
          message: 'User 1 submitted answers for your review.',
        });
      } else if (msg && msg.type === 'RECOVERY_COMPLETED') {
        setLiveToast({
          title: 'Item Recovered!',
          message: 'Both parties confirmed the handover.',
        });
      }
    });
    return unsubscribe;
  }, [session, refreshFinderData]);

  const handleLogout = () => {
    clearTabSession();
    setSession(null);
    router.push('/');
  };

  const handleClaimDecision = async (
    claimId: string,
    decision: 'accepted' | 'rejected',
    defaultLocation: string
  ) => {
    setErrorMsg(null);
    const reason = (decisionReasons[claimId] ?? '').trim();
    if (reason.length < 4) {
      setErrorMsg('Please enter a brief review reason (at least 4 characters).');
      return;
    }

    try {
      await processFinderClaimDecisionWorkflow({
        claimId,
        decision,
        reason,
        handoverLocation: handoverLocOverrides[claimId] ?? defaultLocation,
      });
      await refreshFinderData();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to record claim decision.'
      );
    }
  };

  const handleConfirmHandedOver = async (recoveryId: string) => {
    setErrorMsg(null);
    const code = handoverCodeByRec[recoveryId] ?? '';
    try {
      await confirmPortalHandoverWorkflow({
        recoveryId,
        portal: 'finder',
        enteredCode: code,
      });
      await refreshFinderData();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to confirm handover.'
      );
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
            User 2 Portal — Sign In Required
          </h1>
          <p className="text-sm text-[#4A453C]">
            Sign in to access User 2 Portal (<code>user2</code> / <code>demo123</code>).
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                const s = quickLoginForPortal('finder');
                setSession(s);
                void refreshFinderData();
              }}
              className="rounded-xl bg-[#111111] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#2A2620]"
            >
              Quick Sign In as User 2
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
      portal="finder"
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
            Welcome User 2
          </span>
          <h1 className="text-2xl font-extrabold text-[#111111]">
            Report a Found Item
          </h1>
          <p className="text-sm text-[#4A453C] mt-0.5">
            Capture or upload a found item photo below. Submitting immediately activates Drishti AI Detective to scan all active lost reports and notify the rightful owner.
          </p>
        </div>

        <div className="flex flex-wrap gap-3 text-xs">
          <div className="rounded-xl border border-[#D8CFC0] bg-[#FAF7F0] px-3.5 py-2 text-center">
            <p className="font-semibold text-[#111111]">My Found Reports</p>
            <p className="text-lg font-extrabold text-[#111111]">
              {myFoundReports.length}
            </p>
          </div>
          <div className="rounded-xl border border-[#D8CFC0] bg-[#FAF7F0] px-3.5 py-2 text-center">
            <p className="font-semibold text-[#111111]">Ownership Claims</p>
            <p className="text-lg font-extrabold text-[#111111]">{claims.length}</p>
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

      {/* Found Report Form + Live AI Detective */}
      <div className="space-y-5">
        <PortalReportForm
          portal="finder"
          onDetectiveSnapshot={setDetectiveSnapshot}
          onReportSubmitted={async ({ report, snapshot }) => {
            try {
              window.sessionStorage.setItem(
                `drishti_analysis_${report.id}`,
                JSON.stringify(snapshot)
              );
            } catch {
              // Ignore sessionStorage quota issues
            }
            await refreshFinderData();
            router.push(`/analysis?reportId=${report.id}&from=finder`);
          }}
        />

        <AIDetectivePanel
          snapshot={detectiveSnapshot}
          agentEvents={agentEvents}
          matchedPairs={matchedLostPairs.slice(0, 2)}
        />
      </div>

      {/* Ownership Claims & Handover Coordination */}
      <section aria-labelledby="finder-claims-heading" className="space-y-4">
        <h2 id="finder-claims-heading" className="text-xl font-bold text-[#111111]">
          Ownership Claims &amp; Handover Status
        </h2>

        {claims.length === 0 ? (
          <div className="rounded-2xl border border-[#D8CFC0] bg-white p-6 text-center text-sm text-[#4A453C]">
            No ownership claims submitted yet. When User 1 initiates verification on a match, the claim appears here for your review.
          </div>
        ) : (
          <div className="space-y-4">
            {claims.map(({ claim, found }) => {
              const rec = recoveries.find((r) => r.claimId === claim.id);
              const awaitingReview =
                claim.status === 'Claim Under Review' ||
                claim.status === 'Ownership Verification';

              return (
                <article
                  key={claim.id}
                  className="rounded-2xl border border-[#D8CFC0] bg-white p-5 sm:p-6 shadow-xs space-y-4 animate-fade-slide-up"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D8CFC0] pb-3">
                    <div>
                      <h3 className="text-base font-bold text-[#111111]">
                        Claim for: {found?.itemName ?? 'Found Item'}
                      </h3>
                      <p className="text-xs text-[#4A453C]">
                        Claim ID: <code>{claim.id.slice(0, 14)}</code>
                      </p>
                    </div>
                    <StatusBadge status={rec?.status ?? claim.status} />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                    <div className="rounded-xl border border-[#D8CFC0] bg-[#FAF7F0] p-3.5 space-y-2">
                      <p className="font-bold text-[#111111] text-sm">
                        User 1 Answers &amp; Gemini Assessment
                      </p>
                      {claim.assessment ? (
                        <div className="space-y-1">
                          <StatusBadge status={claim.assessment.assessment} />
                          <p className="text-[#4A453C]">{claim.assessment.public_summary}</p>
                        </div>
                      ) : (
                        <p className="text-[#4A453C]">Awaiting claimant responses.</p>
                      )}
                      {claim.answers.length > 0 && (
                        <ul className="space-y-1 pt-2 border-t border-[#D8CFC0]">
                          {claim.answers.map((a) => (
                            <li key={a.questionId}>
                              <p className="font-semibold text-[#111111]">{a.question}</p>
                              <p className="text-[#4A453C]">Answer: {a.answer}</p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="rounded-xl border border-[#D8CFC0] bg-[#FAF7F0] p-3.5 space-y-2">
                      <p className="font-bold text-[#111111] text-sm">
                        Your Private Distinguishing Evidence
                      </p>
                      <p className="text-[#111111]">
                        {found?.privateDistinguishingEvidence ?? 'Not recorded'}
                      </p>
                      <p className="text-[#4A453C] pt-2 border-t border-[#D8CFC0]">
                        Suggested Handover: {found?.suggestedHandoverLocation ?? 'Campus Security Desk'}
                      </p>
                    </div>
                  </div>

                  {awaitingReview && (
                    <div className="rounded-xl border border-[#D8CFC0] bg-[#FAF7F0] p-4 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor={`finder-reason-${claim.id}`}
                            className="block text-xs font-semibold text-[#111111] mb-1"
                          >
                            Review Decision Reason <span className="text-red-700">*</span>
                          </label>
                          <input
                            id={`finder-reason-${claim.id}`}
                            type="text"
                            value={decisionReasons[claim.id] ?? ''}
                            onChange={(e) =>
                              setDecisionReasons((prev) => ({
                                ...prev,
                                [claim.id]: e.target.value,
                              }))
                            }
                            placeholder="e.g., Claimant verified the hidden initials."
                            className="w-full rounded-lg border border-[#C9BFA9] bg-white px-3 py-2 text-sm text-[#111111]"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`finder-handover-${claim.id}`}
                            className="block text-xs font-semibold text-[#111111] mb-1"
                          >
                            Safe Handover Location
                          </label>
                          <input
                            id={`finder-handover-${claim.id}`}
                            type="text"
                            value={
                              handoverLocOverrides[claim.id] ??
                              found?.suggestedHandoverLocation ??
                              'Campus Security & Lost-and-Found Desk'
                            }
                            onChange={(e) =>
                              setHandoverLocOverrides((prev) => ({
                                ...prev,
                                [claim.id]: e.target.value,
                              }))
                            }
                            className="w-full rounded-lg border border-[#C9BFA9] bg-white px-3 py-2 text-sm text-[#111111]"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            void handleClaimDecision(
                              claim.id,
                              'accepted',
                              found?.suggestedHandoverLocation ?? 'Campus Security Desk'
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#111111] px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-[#2A2620]"
                        >
                          <ShieldCheck className="h-4 w-4" aria-hidden={true} />
                          <span>Accept Claim &amp; Generate Handover Code</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleClaimDecision(
                              claim.id,
                              'rejected',
                              found?.suggestedHandoverLocation ?? 'Campus Security Desk'
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-white px-4 py-2 text-xs sm:text-sm font-bold text-red-700 hover:bg-red-50"
                        >
                          <XCircle className="h-4 w-4" aria-hidden={true} />
                          <span>Reject Claim</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {rec && (
                    <div className="rounded-xl border border-[#C9BFA9] bg-[#FAF7F0] p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-bold text-[#111111]">
                          Handover Ready at {rec.handoverLocation}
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

                      {rec.status !== 'Recovered' && !rec.finderConfirmed && (
                        <div className="flex flex-wrap items-end gap-2.5">
                          <div>
                            <label
                              htmlFor={`finder-code-${rec.id}`}
                              className="block text-xs font-semibold text-[#111111] mb-1"
                            >
                              Enter Handover Confirmation Code
                            </label>
                            <input
                              id={`finder-code-${rec.id}`}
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
                            onClick={() => void handleConfirmHandedOver(rec.id)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#111111] px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-[#2A2620]"
                          >
                            <CheckCircle2 className="h-4 w-4" aria-hidden={true} />
                            <span>Confirm Item Handed Over</span>
                          </button>
                        </div>
                      )}

                      {rec.finderConfirmed && rec.status !== 'Recovered' && (
                        <p className="text-xs font-semibold text-amber-900">
                          Finder handover confirmed — awaiting User 1 receipt confirmation.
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
        )}
      </section>

      {/* My Found Reports + Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl border border-[#D8CFC0] bg-white p-5 shadow-xs space-y-3">
          <h2 className="text-base font-bold text-[#111111]">My Found Reports</h2>
          {myFoundReports.length === 0 ? (
            <p className="text-xs text-[#4A453C]">No found-item reports submitted yet.</p>
          ) : (
            <ul className="divide-y divide-slate-200">
              {myFoundReports.map((r) => (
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
                        {r.category} • {r.location}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Link
                      href={`/analysis?reportId=${r.id}&from=finder`}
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
                            const res = await rescanReportMatchesWorkflow(
                              r.id,
                              setDetectiveSnapshot
                            );
                            try {
                              window.sessionStorage.setItem(
                                `drishti_analysis_${r.id}`,
                                JSON.stringify(res.snapshot)
                              );
                            } catch {
                              // Ignore
                            }
                            router.push(`/analysis?reportId=${r.id}&from=finder`);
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
                Finder Notifications
              </h2>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={async () => {
                  await markAllNotificationsAsReadForPortal('finder');
                  await refreshFinderData();
                }}
                className="text-xs font-semibold text-[#111111] hover:underline"
              >
                Mark all read
              </button>
            )}
          </div>
          {notifications.length === 0 ? (
            <p className="text-xs text-[#4A453C]">
              No notifications yet.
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
                        await refreshFinderData();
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

export default function FinderPortalPage() {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-[#4A453C]">Loading User 2 Portal...</p>}>
      <FinderPortalInner />
    </Suspense>
  );
}
