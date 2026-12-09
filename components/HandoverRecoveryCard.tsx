'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { CheckCircle2, ExternalLink } from 'lucide-react';
import type { PortalType, RecoveryRecord } from '@/types/drishti';

const DynamicMap = dynamic(
  () => import('./LeafletMapClient').then((m) => m.LeafletMapClient),
  { ssr: false }
);

interface HandoverRecoveryCardProps {
  recovery: RecoveryRecord;
  portal: PortalType;
  codeValue: string;
  onCodeChange: (nextCode: string) => void;
  onConfirm: () => void;
  busy?: boolean;
}

/**
 * Shared safe handover & dual-confirmation widget used by both User 1 (Owner) and User 2 (Finder).
 */
export function HandoverRecoveryCard({
  recovery,
  portal,
  codeValue,
  onCodeChange,
  onConfirm,
  busy = false,
}: HandoverRecoveryCardProps) {
  const isOwner = portal === 'owner';
  const partyConfirmed = isOwner ? recovery.ownerConfirmed : recovery.finderConfirmed;
  const waitingText = isOwner
    ? 'Owner receipt confirmed — awaiting User 2 confirmation of handover.'
    : 'Finder handover confirmed — awaiting User 1 receipt confirmation.';

  return (
    <div className="rounded-xl border border-[#C9BFA9] bg-[#FAF7F0] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold text-[#111111]">
          {isOwner
            ? `Safe Handover Details (${recovery.handoverLocation})`
            : `Handover Ready at ${recovery.handoverLocation}`}
        </p>
        <span className="rounded bg-white border border-[#C9BFA9] px-2.5 py-1 text-xs font-mono font-bold text-[#111111]">
          Handover Code: {recovery.confirmationCode}
        </span>
      </div>

      {recovery.handoverCoordinates && (
        <div className="space-y-2">
          <DynamicMap
            latitude={recovery.handoverCoordinates.latitude}
            longitude={recovery.handoverCoordinates.longitude}
            label={recovery.handoverLocation}
          />
          <a
            href={`https://www.openstreetmap.org/directions?to=${recovery.handoverCoordinates.latitude}%2C${recovery.handoverCoordinates.longitude}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-bold text-[#111111] hover:underline"
          >
            <span>Open Directions</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden={true} />
          </a>
        </div>
      )}

      {recovery.status !== 'Recovered' && !partyConfirmed && (
        <div className="flex flex-wrap items-end gap-2.5 pt-1">
          <div>
            <label
              htmlFor={`${portal}-code-${recovery.id}`}
              className="block text-xs font-semibold text-[#111111] mb-1"
            >
              Enter Handover Confirmation Code
            </label>
            <input
              id={`${portal}-code-${recovery.id}`}
              type="text"
              value={codeValue}
              onChange={(e) => onCodeChange(e.target.value)}
              placeholder={recovery.confirmationCode}
              className="rounded-lg border border-[#C9BFA9] bg-white px-3 py-1.5 text-sm font-mono uppercase text-[#111111]"
            />
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#111111] px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-[#2A2620] disabled:opacity-60"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden={true} />
            <span>{isOwner ? 'Confirm Item Received' : 'Confirm Item Handed Over'}</span>
          </button>
        </div>
      )}

      {partyConfirmed && recovery.status !== 'Recovered' && (
        <p className="text-xs font-semibold text-amber-900">{waitingText}</p>
      )}

      <ul className="text-xs text-[#4A453C] space-y-0.5 pt-2 border-t border-[#D8CFC0]">
        {recovery.history.map((h, i) => (
          <li key={i}>
            {new Date(h.timestamp).toLocaleTimeString()} —{' '}
            <strong>{h.toStatus}</strong> ({h.actorLabel}): {h.note}
          </li>
        ))}
      </ul>
    </div>
  );
}
