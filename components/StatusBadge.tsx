'use client';

import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cpu,
  HelpCircle,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  AgentExecutionStatus,
  MatchClassification,
  VerificationAssessmentStatus,
  WorkflowStatus,
} from '@/types/drishti';

type AnyBadgeStatus =
  | WorkflowStatus
  | AgentExecutionStatus
  | MatchClassification
  | VerificationAssessmentStatus;

interface StyleDef {
  label: string;
  classes: string;
  Icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}

const STATUS_MAP: Record<string, StyleDef> = {
  'Lost Reported': {
    label: 'Lost Reported',
    classes: 'bg-slate-100 text-slate-800 border-slate-300',
    Icon: Clock,
  },
  Searching: {
    label: 'Searching',
    classes: 'bg-[#FAF7F0] text-[#111111] border-[#C9BFA9]',
    Icon: Search,
  },
  'Potential Match': {
    label: 'Potential Match',
    classes: 'bg-[#111111] text-[#F3EEE3] border-[#111111]',
    Icon: Search,
  },
  'Ownership Verification': {
    label: 'Ownership Verification',
    classes: 'bg-amber-50 text-amber-950 border-amber-400',
    Icon: HelpCircle,
  },
  'Claim Under Review': {
    label: 'Claim Under Review',
    classes: 'bg-amber-100 text-amber-950 border-amber-400',
    Icon: AlertTriangle,
  },
  'Claim Accepted': {
    label: 'Claim Accepted',
    classes: 'bg-[#FAF7F0] text-[#111111] border-[#111111]/40',
    Icon: ShieldCheck,
  },
  'Handover Ready': {
    label: 'Handover Ready',
    classes: 'bg-[#111111] text-[#F3EEE3] border-[#111111]',
    Icon: ShieldCheck,
  },
  'Awaiting Confirmation': {
    label: 'Awaiting Confirmation',
    classes: 'bg-amber-50 text-amber-950 border-amber-400',
    Icon: Clock,
  },
  Recovered: {
    label: 'Recovered',
    classes: 'bg-[#111111] text-[#F3EEE3] border-[#111111]',
    Icon: CheckCircle2,
  },
  'Analysis Failed': {
    label: 'Analysis Failed',
    classes: 'bg-red-50 text-red-900 border-red-300',
    Icon: XCircle,
  },
  'Claim Rejected': {
    label: 'Claim Rejected',
    classes: 'bg-red-50 text-red-900 border-red-300',
    Icon: XCircle,
  },
  'Match Dismissed': {
    label: 'Match Dismissed',
    classes: 'bg-slate-100 text-slate-700 border-slate-300',
    Icon: XCircle,
  },
  Closed: {
    label: 'Closed',
    classes: 'bg-slate-100 text-slate-700 border-slate-300',
    Icon: CheckCircle2,
  },
  Pending: {
    label: 'Pending',
    classes: 'bg-slate-100 text-slate-800 border-slate-300',
    Icon: Clock,
  },
  Running: {
    label: 'Running',
    classes: 'bg-[#FAF7F0] text-[#111111] border-[#C9BFA9]',
    Icon: Cpu,
  },
  Completed: {
    label: 'Completed',
    classes: 'bg-[#111111] text-[#F3EEE3] border-[#111111]',
    Icon: CheckCircle2,
  },
  Failed: {
    label: 'Failed',
    classes: 'bg-red-50 text-red-900 border-red-300',
    Icon: XCircle,
  },
  'Requires Review': {
    label: 'Requires Review',
    classes: 'bg-amber-100 text-amber-950 border-amber-400',
    Icon: AlertTriangle,
  },
  strong_candidate: {
    label: 'Strong Candidate',
    classes: 'bg-[#111111] text-[#F3EEE3] border-[#111111]',
    Icon: CheckCircle2,
  },
  possible_candidate: {
    label: 'Possible Candidate',
    classes: 'bg-amber-50 text-amber-950 border-amber-400',
    Icon: HelpCircle,
  },
  insufficient_match: {
    label: 'Insufficient Match',
    classes: 'bg-[#FAF7F0] text-[#4A453C] border-[#C9BFA9]',
    Icon: XCircle,
  },
  supported: {
    label: 'Supported',
    classes: 'bg-[#111111] text-[#F3EEE3] border-[#111111]',
    Icon: CheckCircle2,
  },
  unsupported: {
    label: 'Unsupported',
    classes: 'bg-red-50 text-red-900 border-red-300',
    Icon: XCircle,
  },
  inconclusive: {
    label: 'Inconclusive',
    classes: 'bg-amber-50 text-amber-900 border-amber-300',
    Icon: HelpCircle,
  },
};

export function StatusBadge({ status }: { status: AnyBadgeStatus }) {
  const def = STATUS_MAP[status] ?? {
    label: status,
    classes: 'bg-slate-100 text-slate-800 border-slate-300',
    Icon: Clock,
  };
  const { Icon } = def;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap transition-colors ${def.classes}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden={true} />
      <span>{def.label}</span>
    </span>
  );
}
