'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Loader2,
  MapPin,
  Radio,
  Send,
} from 'lucide-react';
import { AIDetectivePanel } from '@/components/AIDetectivePanel';
import { DrishtiLogo } from '@/components/DrishtiLogo';
import { StatusBadge } from '@/components/StatusBadge';
import {
  rescanReportMatchesWorkflow,
  sendCaughtItemMessageToOwnerWorkflow,
} from '@/lib/agents/orchestrator';
import { haversineDistanceMeters } from '@/lib/matching/engine';
import { getDb } from '@/lib/storage/db';
import { getTabSession, quickLoginForPortal } from '@/lib/storage/session';
import { subscribeCrossTabEvents } from '@/lib/sync/cross-tab';
import type {
  AgentEventRecord,
  EvaluatedCandidateSummary,
  GeoCoordinates,
  LiveDetectiveSnapshot,
  MatchRecord,
  PortalType,
  ReportRecord,
} from '@/types/drishti';

const DynamicMap = dynamic(
  () => import('@/components/LeafletMapClient').then((m) => m.LeafletMapClient),
  {
    ssr: false,
    loading: () => (
      <div className="h-56 w-full rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center text-xs text-slate-600">
        Loading free OpenStreetMap...
      </div>
    ),
  }
);

function AnalysisContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const reportId = searchParams.get('reportId');
  const fromParam = searchParams.get('from');
  const fromPortal: PortalType = fromParam === 'owner' ? 'owner' : 'finder';

  const [report, setReport] = useState<ReportRecord | null>(null);
  const [snapshot, setSnapshot] = useState<LiveDetectiveSnapshot | null>(null);
  const [matchedPairs, setMatchedPairs] = useState<
    Array<{ match: MatchRecord; counterpart: ReportRecord }>
  >([]);
  const [agentEvents, setAgentEvents] = useState<AgentEventRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [customMessage, setCustomMessage] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);
  const [messageSentBanner, setMessageSentBanner] = useState<string | null>(null);
  const [locatingNow, setLocatingNow] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAnalysisContext = useCallback(async () => {
    if (!reportId) {
      setLoading(false);
      return;
    }

    const db = getDb();
    const [targetReport, allReports, allMatches, allEvents] = await Promise.all([
      db.reports.get(reportId),
      db.reports.toArray(),
      db.matches.toArray(),
      db.agent_events.toArray(),
    ]);

    if (!targetReport) {
      setLoading(false);
      return;
    }

    const reportMap = new Map(allReports.map((r) => [r.id, r]));
    const relevantMatches = allMatches.filter(
      (m) =>
        m.status !== 'dismissed' &&
        (m.lostReportId === targetReport.id || m.foundReportId === targetReport.id)
    );

    const pairs: Array<{ match: MatchRecord; counterpart: ReportRecord }> = [];
    for (const m of relevantMatches) {
      const counterpartId =
        targetReport.type === 'lost' ? m.foundReportId : m.lostReportId;
      const counterpart = reportMap.get(counterpartId);
      if (counterpart) {
        pairs.push({ match: m, counterpart });
      }
    }

    // Read cached snapshot from sessionStorage if saved by the portal right before redirect
    let loadedSnapshot: LiveDetectiveSnapshot | null = null;
    try {
      const raw = window.sessionStorage.getItem(`drishti_analysis_${reportId}`);
      if (raw) {
        loadedSnapshot = JSON.parse(raw) as LiveDetectiveSnapshot;
      }
    } catch {
      loadedSnapshot = null;
    }

    if (!loadedSnapshot) {
      const evaluated: EvaluatedCandidateSummary[] = pairs.map(({ match, counterpart }) => ({
        lostReportId: match.lostReportId,
        foundReportId: match.foundReportId,
        counterpartName: counterpart.itemName,
        counterpartLocation: counterpart.location,
        counterpartImageId: counterpart.imageId,
        verdict:
          match.breakdown.classification === 'strong_candidate'
            ? 'same_product'
            : match.breakdown.classification === 'possible_candidate'
              ? 'possible_match'
              : 'wrong_product',
        matchScore: match.breakdown.match_score,
        classification: match.breakdown.classification,
        sameItemType: null,
        explanation: match.breakdown.explanation,
        similarities: match.breakdown.similarities,
        contradictions: match.breakdown.contradictions,
        uncertainties: match.breakdown.uncertainties,
        directComparisonUsed: Boolean(match.breakdown.direct_comparison_used),
      }));

      loadedSnapshot = {
        workflowId: `wf-match-${targetReport.id.slice(0, 10)}`,
        step: pairs.length > 0 ? 'Completed' : 'No compatible match',
        imageId: targetReport.imageId,
        candidatesChecked: allReports.filter((r) => r.type !== targetReport.type).length,
        matchesCreated: pairs.length,
        notificationSent: pairs.length > 0,
        errorMessage: null,
        startedAt: targetReport.createdAt,
        completedAt: targetReport.updatedAt,
        durationMs: null,
        analysis: targetReport.aiAnalysis,
        evaluatedCandidates: evaluated,
      };
    }

    setReport(targetReport);
    setMatchedPairs(pairs);
    setSnapshot(loadedSnapshot);
    setAgentEvents(allEvents.sort((a, b) => b.startedAt.localeCompare(a.startedAt)));
    setCustomMessage((prev) =>
      prev ||
      `Your item (${targetReport.itemName}) has been caught/found at ${targetReport.location}! Open your Owner Portal to verify ownership.`
    );
    setLoading(false);
  }, [reportId]);

  useEffect(() => {
    // Ensure tab session matches the portal user came from if needed
    const existing = getTabSession();
    if (!existing) {
      quickLoginForPortal(fromPortal);
    }
    const id = setTimeout(() => {
      void loadAnalysisContext();
    }, 0);
    return () => clearTimeout(id);
  }, [fromPortal, loadAnalysisContext]);

  useEffect(() => {
    return subscribeCrossTabEvents(() => {
      void loadAnalysisContext();
    });
  }, [loadAnalysisContext]);

  const handleDetectAndSaveLiveLocation = () => {
    if (!report) return;
    setErrorMsg(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setErrorMsg('Browser geolocation is unavailable.');
      return;
    }
    setLocatingNow(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const coords: GeoCoordinates = {
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
          accuracyMeters: Math.round(pos.coords.accuracy || 0),
          capturedAt: new Date().toISOString(),
        };
        await getDb().reports.update(report.id, {
          coordinates: coords,
          handoverCoordinates: report.type === 'found' ? coords : report.handoverCoordinates,
          updatedAt: new Date().toISOString(),
        });
        await rescanReportMatchesWorkflow(report.id, (snap) => {
          try {
            window.sessionStorage.setItem(
              `drishti_analysis_${report.id}`,
              JSON.stringify(snap)
            );
          } catch {
            // Ignore storage limit
          }
          setSnapshot(snap);
        });
        setLocatingNow(false);
        await loadAnalysisContext();
      },
      () => {
        setLocatingNow(false);
        setErrorMsg(
          'Location permission denied or unavailable. Please grant browser location access.'
        );
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 0 }
    );
  };

  const handleSendCaughtMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!report) return;
    setErrorMsg(null);
    setSendingMessage(true);
    try {
      const primaryMatch = matchedPairs[0];
      await sendCaughtItemMessageToOwnerWorkflow({
        foundReportId: report.id,
        lostReportId: primaryMatch?.counterpart.id,
        matchId: primaryMatch?.match.id,
        customMessage,
      });
      setMessageSentBanner(
        'Message delivered! User 1 will receive "Your item is caught / found!" immediately in the Owner Portal.'
      );
      await loadAnalysisContext();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to send message to User 1.'
      );
    } finally {
      setSendingMessage(false);
    }
  };

  const backHref = fromPortal === 'owner' ? '/owner' : '/finder';
  const backLabel =
    fromPortal === 'owner' ? 'Back to User 1 (Owner) Portal' : 'Back to User 2 (Finder) Portal';

  const primaryCounterpartWithCoords = matchedPairs.find(
    (p) => p.counterpart.coordinates !== null
  );
  const distanceMeters =
    report?.coordinates && primaryCounterpartWithCoords?.counterpart.coordinates
      ? Math.round(
          haversineDistanceMeters(
            report.coordinates,
            primaryCounterpartWithCoords.counterpart.coordinates
          )
        )
      : null;

  return (
    <div className="min-h-screen flex flex-col bg-[#F3EEE3] text-[#111111]">
      <header className="sticky top-0 z-40 border-b border-[#D8CFC0] bg-[#FAF7F0]/95 backdrop-blur-xs">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-2.5">
              <DrishtiLogo size={36} />
              <div className="leading-tight">
                <span className="block text-lg font-semibold tracking-tight text-[#111111]">
                  DRISHTI
                </span>
                <span className="block text-[11px] italic text-[#4A453C]">
                  AI Analysis &amp; Live Location Results
                </span>
              </div>
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D8CFC0] bg-white px-2.5 py-1 text-xs font-semibold text-[#111111]">
              <Radio className="h-3.5 w-3.5 text-[#111111]" aria-hidden={true} />
              Live Cross-Tab Sync
            </span>
            <button
              type="button"
              onClick={() => router.push(backHref)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#111111] px-4 py-2 text-xs sm:text-sm font-semibold text-[#F3EEE3] hover:bg-[#2A2620] transition-colors"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden={true} />
              <span>{backLabel}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {loading ? (
          <p className="text-sm text-[#4A453C]">Loading AI analysis results...</p>
        ) : !report ? (
          <div className="rounded-3xl border border-[#111111]/15 bg-[#FAF7F0] p-8 text-center space-y-3">
            <h1 className="text-xl font-semibold text-[#111111]">Report Analysis Not Found</h1>
            <p className="text-sm text-[#4A453C]">
              Return to a portal to upload a photograph and run Drishti AI Detective.
            </p>
            <Link
              href={backHref}
              className="inline-flex rounded-xl bg-[#111111] px-4 py-2 text-sm font-semibold text-[#F3EEE3] hover:bg-[#2A2620]"
            >
              {backLabel}
            </Link>
          </div>
        ) : (
          <>
            {/* Top Report Summary Header */}
            <section className="rounded-3xl border border-[#111111]/15 bg-[#FAF7F0] p-5 sm:p-6 shadow-xs flex flex-wrap items-center justify-between gap-4 animate-fade-slide-up">
              <div>
                <span className="text-xs font-semibold uppercase tracking-widest text-[#4A453C]">
                  {report.type === 'found' ? 'Found Item Analysis' : 'Lost Item AI Search'}
                </span>
                <h1 className="text-2xl font-semibold text-[#111111]">
                  {report.itemName}
                </h1>
                <p className="text-sm text-[#4A453C]">
                  {report.category} • {report.primaryColor} • Location: {report.location}
                </p>
              </div>
              <StatusBadge status={report.status} />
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

            {/* Full Drishti AI Detective Analysis & Product Verdict */}
            <AIDetectivePanel
              snapshot={snapshot}
              agentEvents={agentEvents}
              matchedPairs={matchedPairs}
            />

            {/* Direct Message to User 1 ("Your item is caught!") */}
            {report.type === 'found' && (
              <section
                aria-labelledby="caught-message-heading"
                className="rounded-3xl border border-[#111111]/20 bg-[#FAF7F0] p-5 sm:p-6 shadow-[0_10px_30px_rgb(17,17,17,0.05)] space-y-4 animate-fade-slide-up"
              >
                <div className="flex items-center gap-2">
                  <Send className="h-5 w-5 text-[#111111]" aria-hidden={true} />
                  <div>
                    <h2 id="caught-message-heading" className="text-lg font-semibold text-[#111111]">
                      Notify User 1 — Your Item Is Caught / Found!
                    </h2>
                    <p className="text-xs text-[#4A453C]">
                      Send an instant notification with your item&apos;s live location directly to User 1&apos;s Owner Portal.
                    </p>
                  </div>
                </div>

                {messageSentBanner && (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-xl border border-[#111111]/25 bg-white p-3 text-sm font-semibold text-[#111111]"
                  >
                    <CheckCircle2 className="h-5 w-5 text-[#111111] shrink-0" aria-hidden={true} />
                    <span>{messageSentBanner}</span>
                  </div>
                )}

                <form onSubmit={handleSendCaughtMessage} className="space-y-3">
                  <div>
                    <label
                      htmlFor="caught-owner-message"
                      className="block text-xs font-semibold text-[#111111] mb-1"
                    >
                      Message to User 1 (Owner)
                    </label>
                    <textarea
                      id="caught-owner-message"
                      rows={2}
                      required
                      value={customMessage}
                      onChange={(e) => setCustomMessage(e.target.value)}
                      className="w-full rounded-xl border border-[#C9BFA9] bg-white px-3 py-2 text-sm text-[#111111]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={sendingMessage}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#111111] px-5 py-2.5 text-sm font-semibold text-[#F3EEE3] hover:bg-[#2A2620] disabled:opacity-60 transition-colors"
                  >
                    {sendingMessage ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden={true} />
                    ) : (
                      <Send className="h-4 w-4" aria-hidden={true} />
                    )}
                    <span>Send &ldquo;Your Item Is Caught&rdquo; Message to User 1</span>
                  </button>
                </form>
              </section>
            )}

            {/* Live Location & Free OpenStreetMap Section */}
            <section
              aria-labelledby="live-map-heading"
              className="rounded-3xl border border-[#111111]/15 bg-[#FAF7F0] p-5 sm:p-6 shadow-xs space-y-4 animate-fade-slide-up"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <MapPin className="h-5 w-5 text-[#111111]" aria-hidden={true} />
                  <div>
                    <h2 id="live-map-heading" className="text-lg font-semibold text-[#111111]">
                      Live Location on Free OpenStreetMap
                    </h2>
                    <p className="text-xs text-[#4A453C]">
                      Reported area: <strong>{report.location}</strong>
                      {distanceMeters !== null && (
                        <>
                          {' '}
                          • Distance to matched report:{' '}
                          <strong>
                            ~
                            {distanceMeters < 1000
                              ? `${distanceMeters} m`
                              : `${(distanceMeters / 1000).toFixed(2)} km`}
                          </strong>
                        </>
                      )}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={locatingNow}
                  onClick={handleDetectAndSaveLiveLocation}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#111111] px-4 py-2 text-xs font-semibold text-[#F3EEE3] hover:bg-[#2A2620] disabled:opacity-60"
                >
                  {locatingNow ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden={true} />
                  ) : (
                    <MapPin className="h-3.5 w-3.5" aria-hidden={true} />
                  )}
                  <span>
                    {report.coordinates ? 'Refresh Live Location' : 'Detect Live Location'}
                  </span>
                </button>
              </div>

              {report.coordinates ? (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#4A453C]">
                    <span>
                      GPS Coordinates:{' '}
                      <strong className="font-mono text-[#111111]">
                        {report.coordinates.latitude}, {report.coordinates.longitude}
                      </strong>{' '}
                      (accuracy ±{report.coordinates.accuracyMeters} m)
                    </span>
                    <a
                      href={`https://www.openstreetmap.org/?mlat=${report.coordinates.latitude}&mlon=${report.coordinates.longitude}#map=17/${report.coordinates.latitude}/${report.coordinates.longitude}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#111111] hover:underline"
                    >
                      <span>Open Full OpenStreetMap</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden={true} />
                    </a>
                  </div>

                  <DynamicMap
                    latitude={report.coordinates.latitude}
                    longitude={report.coordinates.longitude}
                    label={`${report.type === 'found' ? 'Found' : 'Lost'}: ${report.itemName} (${report.location})`}
                    accuracyMeters={report.coordinates.accuracyMeters}
                    extraPins={
                      primaryCounterpartWithCoords?.counterpart.coordinates
                        ? [
                            {
                              latitude:
                                primaryCounterpartWithCoords.counterpart.coordinates
                                  .latitude,
                              longitude:
                                primaryCounterpartWithCoords.counterpart.coordinates
                                  .longitude,
                              label: `Matched ${primaryCounterpartWithCoords.counterpart.type}: ${primaryCounterpartWithCoords.counterpart.itemName}`,
                              color: 'amber',
                            },
                          ]
                        : []
                    }
                  />
                </div>
              ) : (
                <p className="rounded-2xl border border-[#D8CFC0] bg-white p-4 text-xs text-[#4A453C]">
                  No GPS coordinates captured yet for this report. Click{' '}
                  <strong>Detect Live Location</strong> above to capture live coordinates and display them on the free OpenStreetMap.
                </p>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}

export default function AnalysisPage() {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-slate-600">Loading AI Analysis...</p>}>
      <AnalysisContent />
    </Suspense>
  );
}
