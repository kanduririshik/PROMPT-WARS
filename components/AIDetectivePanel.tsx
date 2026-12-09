'use client';

import React from 'react';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  Clock,
  Cpu,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { StatusBadge } from './StatusBadge';
import { StoredImagePreview } from './StoredImagePreview';
import {
  clearAgentTimelineEvents,
  isStaleUnconfiguredAgentEvent,
} from '@/lib/storage/db';
import { broadcastDrishtiEvent } from '@/lib/sync/cross-tab';
import type {
  AgentEventRecord,
  DetectiveStepState,
  LiveDetectiveSnapshot,
  MatchRecord,
  ReportRecord,
} from '@/types/drishti';

const DETECTIVE_PIPELINE: DetectiveStepState[] = [
  'Analysing image',
  'Extracting visual characteristics',
  'Searching existing reports',
  'Comparing compatible candidates',
  'Calculating similarity',
  'Sending match notification',
  'Completed',
];

interface AIDetectivePanelProps {
  snapshot: LiveDetectiveSnapshot | null;
  agentEvents: AgentEventRecord[];
  matchedPairs?: Array<{
    match: MatchRecord;
    counterpart: ReportRecord;
  }>;
  onRetry?: () => void;
}

export function AIDetectivePanel({
  snapshot,
  agentEvents,
  matchedPairs = [],
  onRetry,
}: AIDetectivePanelProps) {
  if (!snapshot) {
    return null;
  }

  const isRunning =
    snapshot.step !== 'Completed' &&
    snapshot.step !== 'No compatible match' &&
    snapshot.step !== 'Processing failed' &&
    snapshot.step !== 'Waiting for input';

  const effectiveStep: DetectiveStepState =
    snapshot.step === 'No compatible match' && matchedPairs.length > 0
      ? 'Completed'
      : snapshot.step;

  const currentIdx = DETECTIVE_PIPELINE.indexOf(effectiveStep);

  const hasSuccessfulVision = agentEvents.some(
    (evt) =>
      evt.agentId === 'vision_agent' &&
      (evt.status === 'Completed' || evt.status === 'Requires Review')
  );
  const visibleEvents = hasSuccessfulVision
    ? agentEvents.filter((evt) => !isStaleUnconfiguredAgentEvent(evt))
    : agentEvents;

  const handleClearTimeline = async () => {
    await clearAgentTimelineEvents();
    broadcastDrishtiEvent(
      'AI_ANALYSIS_COMPLETED',
      'timeline-cleared',
      'Cleared agent timeline'
    );
  };

  return (
    <section
      aria-labelledby="ai-detective-heading"
      aria-live="polite"
      className="rounded-3xl border border-[#111111]/15 bg-[#FAF7F0] p-5 sm:p-6 shadow-[0_10px_30px_rgb(17,17,17,0.05)] space-y-5 animate-fade-slide-up"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D8CFC0] pb-4">
        <div className="flex items-center gap-2.5">
          <div className="rounded-xl border border-[#111111]/15 bg-white p-2 text-[#111111]">
            <Bot
              className={`h-5 w-5 ${isRunning ? 'animate-soft-pulse' : ''}`}
              aria-hidden={true}
            />
          </div>
          <div>
            <h2
              id="ai-detective-heading"
              className="text-lg font-semibold text-[#111111]"
            >
              Drishti AI Detective
            </h2>
            <p className="text-xs italic text-[#4A453C]">
              Real-time Gemini multimodal &amp; multi-agent execution trace
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isRunning && (
            <Loader2
              className="h-4 w-4 animate-spin text-[#111111]"
              aria-hidden={true}
            />
          )}
          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold border ${
              effectiveStep === 'Processing failed'
                ? 'bg-red-50 text-red-900 border-red-300'
                : effectiveStep === 'Completed'
                  ? 'bg-[#111111] text-[#F3EEE3] border-[#111111]'
                  : effectiveStep === 'No compatible match'
                    ? 'bg-white text-[#4A453C] border-[#C9BFA9]'
                    : 'bg-white text-[#111111] border-[#111111]/30'
            }`}
          >
            {effectiveStep}
          </span>
        </div>
      </div>

      {/* Live Execution Pipeline */}
      <ol className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
        {DETECTIVE_PIPELINE.map((stage, idx) => {
          const isDone =
            effectiveStep === 'Completed' ||
            (effectiveStep === 'No compatible match' && idx <= 4) ||
            (currentIdx >= 0 && idx < currentIdx);
          const isCurrent = effectiveStep === stage;

          return (
            <li
              key={stage}
              className={`rounded-xl border p-2.5 text-xs transition-all duration-200 ${
                isCurrent
                  ? 'border-[#111111] bg-white text-[#111111] font-semibold shadow-xs'
                  : isDone
                    ? 'border-[#C9BFA9] bg-white/80 text-[#111111]'
                    : 'border-[#E2DACB] bg-[#F3EEE3]/70 text-[#6B6457]'
              }`}
            >
              <div className="flex items-center gap-1 mb-1">
                {isDone ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#111111] shrink-0" aria-hidden={true} />
                ) : isCurrent ? (
                  <Cpu className="h-3.5 w-3.5 text-[#111111] shrink-0" aria-hidden={true} />
                ) : (
                  <Clock className="h-3.5 w-3.5 text-[#787163] shrink-0" aria-hidden={true} />
                )}
                <span className="text-[11px] font-semibold">Step {idx + 1}</span>
              </div>
              <p className="leading-snug">{stage}</p>
            </li>
          );
        })}
      </ol>

      {/* Summary & Photo + Characteristics */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-[#D8CFC0] bg-white p-3.5 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#4A453C]">
            Submitted Photograph
          </p>
          {isRunning && snapshot.previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={snapshot.previewUrl}
              alt="Submitted item photograph inspected by Drishti AI Detective"
              className="h-40 w-full object-contain rounded-xl border border-[#E2DACB] bg-[#FAF7F0]"
            />
          ) : (
            <StoredImagePreview
              imageId={snapshot.imageId}
              refreshKey={effectiveStep}
              alt="Submitted item photograph inspected by Drishti AI Detective"
              className="h-40 w-full object-contain rounded-xl border border-[#E2DACB] bg-[#FAF7F0]"
            />
          )}
        </div>

        <div className="rounded-2xl border border-[#D8CFC0] bg-white p-3.5 space-y-2">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-4 w-4 text-[#111111]" aria-hidden={true} />
            <p className="text-xs font-semibold uppercase tracking-widest text-[#4A453C]">
              Detected Visual Characteristics
            </p>
          </div>
          {snapshot.analysis ? (
            <dl className="text-xs space-y-1 text-[#4A453C]">
              <div>
                <dt className="inline font-semibold text-[#111111]">Object: </dt>
                <dd className="inline">{snapshot.analysis.item_name ?? 'Unclear'}</dd>
              </div>
              <div>
                <dt className="inline font-semibold text-[#111111]">Category: </dt>
                <dd className="inline">{snapshot.analysis.category ?? 'Unclear'}</dd>
              </div>
              <div>
                <dt className="inline font-semibold text-[#111111]">Colors: </dt>
                <dd className="inline">{snapshot.analysis.colors.join(', ') || 'Unclear'}</dd>
              </div>
              <div>
                <dt className="inline font-semibold text-[#111111]">Features: </dt>
                <dd className="inline">
                  {snapshot.analysis.distinctive_features.join(', ') || 'None noted'}
                </dd>
              </div>
              {snapshot.analysis.uncertainties.length > 0 && (
                <div>
                  <dt className="inline font-semibold text-amber-950">Uncertainties: </dt>
                  <dd className="inline text-amber-950">
                    {snapshot.analysis.uncertainties.join('; ')}
                  </dd>
                </div>
              )}
            </dl>
          ) : (
            <p className="text-xs text-[#4A453C]">
              Text-based contextual search active (no photograph attached).
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-[#D8CFC0] bg-white p-3.5 space-y-2">
          <div className="flex items-center gap-1.5">
            <Search className="h-4 w-4 text-[#111111]" aria-hidden={true} />
            <p className="text-xs font-semibold uppercase tracking-widest text-[#4A453C]">
              Search &amp; Notification Outcome
            </p>
          </div>
          <dl className="text-xs space-y-1.5 text-[#4A453C]">
            <div>
              <dt className="inline font-semibold text-[#111111]">Candidates Checked: </dt>
              <dd className="inline">{snapshot.candidatesChecked}</dd>
            </div>
            <div>
              <dt className="inline font-semibold text-[#111111]">Matches Created: </dt>
              <dd className="inline">{snapshot.matchesCreated}</dd>
            </div>
            <div>
              <dt className="inline font-semibold text-[#111111]">Notification Status: </dt>
              <dd className="inline">
                {snapshot.notificationSent
                  ? 'Delivered to Owner Portal & Broadcast across tabs'
                  : snapshot.step === 'No compatible match'
                    ? 'Awaiting future compatible reports'
                    : 'Pending'}
              </dd>
            </div>
            {snapshot.durationMs !== null && (
              <div>
                <dt className="inline font-semibold text-[#111111]">Execution Duration: </dt>
                <dd className="inline font-mono">{snapshot.durationMs} ms</dd>
              </div>
            )}
          </dl>
        </div>
      </div>

      {/* Failure Banner + Retry */}
      {snapshot.errorMessage && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden={true} />
            <span>{snapshot.errorMessage}</span>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-800"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden={true} />
              Retry Analysis
            </button>
          )}
        </div>
      )}

      {/* Product Comparison Verdicts (Same Product vs Wrong Product) */}
      {snapshot.evaluatedCandidates && snapshot.evaluatedCandidates.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-[#111111]">
            Product Comparison Verdict (Same vs Wrong Product)
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {snapshot.evaluatedCandidates.map((cand) => {
              const isSame = cand.verdict === 'same_product';
              const isPossible = cand.verdict === 'possible_match';
              return (
                <div
                  key={`${cand.lostReportId}-${cand.foundReportId}`}
                  className={`rounded-2xl border p-4 space-y-3 ${
                    isSame
                      ? 'border-[#111111] bg-white shadow-xs'
                      : isPossible
                        ? 'border-amber-400 bg-amber-50/50'
                        : 'border-red-300 bg-red-50/60'
                  }`}
                >
                  {/* Side-by-side Both Uploaded Photos */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <p className="text-[11px] font-semibold text-[#4A453C]">
                        Submitted Photo (This Portal)
                      </p>
                      <StoredImagePreview
                        imageId={snapshot.imageId}
                        refreshKey={effectiveStep}
                        alt="Submitted item photo"
                        className="h-28 w-full object-cover rounded-xl border border-[#D8CFC0] bg-[#FAF7F0]"
                      />
                    </div>
                    <div className="space-y-1">
                      <p className="text-[11px] font-semibold text-[#4A453C]">
                        Compared Photo ({cand.counterpartName})
                      </p>
                      <StoredImagePreview
                        imageId={cand.counterpartImageId}
                        alt={`Compared product: ${cand.counterpartName}`}
                        className="h-28 w-full object-cover rounded-xl border border-[#D8CFC0] bg-[#FAF7F0]"
                      />
                    </div>
                  </div>

                  <div className="min-w-0 space-y-1 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          isSame
                            ? 'bg-[#111111] text-[#F3EEE3]'
                            : isPossible
                              ? 'bg-amber-800 text-white'
                              : 'bg-red-800 text-white'
                        }`}
                      >
                        {isSame
                          ? 'Same Product Match'
                          : isPossible
                            ? 'Possible Match (Verify)'
                            : 'Wrong / Different Product'}
                      </span>
                      <span className="font-semibold text-[#111111]">
                        {cand.matchScore}% Similarity
                      </span>
                      {cand.directComparisonUsed && (
                        <span className="rounded bg-[#FAF7F0] border border-[#D8CFC0] px-1.5 py-0.5 text-[10px] font-semibold text-[#4A453C]">
                          Gemini Two-Photo Check
                        </span>
                      )}
                    </div>
                    <p className="font-semibold text-[#111111] truncate">
                      {cand.counterpartName} ({cand.counterpartLocation})
                    </p>
                    <p className="text-[#4A453C]">{cand.explanation}</p>
                    {cand.contradictions.length > 0 && (
                      <p className="text-red-900 font-medium">
                        Difference: {cand.contradictions[0]}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Matched Comparison Breakdown */}
      {matchedPairs.length > 0 && (!snapshot.evaluatedCandidates || snapshot.evaluatedCandidates.length === 0) && (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-[#111111]">
            Automatically Identified Match Candidate(s)
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {matchedPairs.map(({ match, counterpart }) => (
              <div
                key={match.id}
                className="rounded-2xl border border-[#C9BFA9] bg-white p-3.5 flex gap-3 items-start"
              >
                <StoredImagePreview
                  imageId={counterpart.imageId}
                  alt={`Candidate match: ${counterpart.itemName}`}
                  className="h-20 w-20 object-cover rounded-xl border border-[#D8CFC0] bg-[#FAF7F0] shrink-0"
                />
                <div className="min-w-0 space-y-1 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[#111111] text-sm">
                      {match.breakdown.match_score}% Match
                    </span>
                    <StatusBadge status={match.breakdown.classification} />
                  </div>
                  <p className="font-semibold text-[#111111] truncate">
                    {counterpart.itemName}
                  </p>
                  <p className="text-[#4A453C]">{match.breakdown.explanation}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Actual Persisted Agent Execution Timeline */}
      {visibleEvents.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#111111]">
              Agent Collaboration Timeline
            </h3>
            <button
              type="button"
              onClick={() => {
                void handleClearTimeline();
              }}
              className="inline-flex items-center gap-1 rounded-full border border-[#111111]/20 bg-white px-2.5 py-1 text-[11px] font-medium text-[#111111] hover:bg-[#F3EEE3]"
            >
              <Trash2 className="h-3 w-3" aria-hidden={true} />
              Clear Log
            </button>
          </div>
          <ul className="divide-y divide-[#E2DACB] rounded-2xl border border-[#D8CFC0] bg-white">
            {visibleEvents.slice(0, 8).map((evt) => (
              <li
                key={evt.id}
                className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[#111111]">{evt.agentName}</span>
                    <span className="rounded bg-[#FAF7F0] border border-[#D8CFC0] px-1.5 py-0.5 text-[10px] font-semibold text-[#4A453C]">
                      {evt.poweredBy}
                    </span>
                  </div>
                  <p className="text-[#4A453C]">{evt.sanitizedOutputSummary}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {evt.durationMs !== null && (
                    <span className="font-mono text-[#4A453C]">{evt.durationMs} ms</span>
                  )}
                  <StatusBadge status={evt.status} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
