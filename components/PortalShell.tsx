'use client';

import React from 'react';
import Link from 'next/link';
import { Bell, ExternalLink, LogOut, Radio } from 'lucide-react';
import { DrishtiLogo } from './DrishtiLogo';
import type { PortalType, TabSession } from '@/types/drishti';

interface PortalShellProps {
  portal: PortalType;
  session: TabSession;
  unreadCount: number;
  liveToast: { title: string; message: string } | null;
  onDismissToast: () => void;
  onLogout: () => void;
  children: React.ReactNode;
}

export function PortalShell({
  portal,
  session,
  unreadCount,
  liveToast,
  onDismissToast,
  onLogout,
  children,
}: PortalShellProps) {
  const counterpartUrl =
    portal === 'owner' ? '/finder?autologin=user2' : '/owner?autologin=user1';
  const counterpartLabel =
    portal === 'owner'
      ? 'Open User 2 (Finder) Tab'
      : 'Open User 1 (Owner) Tab';

  return (
    <div className="min-h-screen flex flex-col bg-[#F3EEE3] text-[#111111]">
      <a
        href="#portal-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-[#111111] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[#F3EEE3]"
      >
        Skip to portal content
      </a>

      <header className="sticky top-0 z-40 border-b border-[#D8CFC0] bg-[#FAF7F0]/95 backdrop-blur-xs">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="flex items-center gap-3">
              <Link href="/" className="flex items-center gap-2.5">
                <DrishtiLogo size={36} />
                <div className="leading-tight">
                  <span className="block text-lg font-semibold tracking-tight text-[#111111]">
                    DRISHTI
                  </span>
                  <span className="block text-[11px] italic text-[#4A453C]">
                    The Vision and Intelligence
                  </span>
                </div>
              </Link>

              <span className="hidden sm:inline-block h-6 w-px bg-[#D8CFC0]" aria-hidden={true} />

              <div className="rounded-xl border border-[#D8CFC0] bg-white px-3 py-1">
                <p className="text-xs font-semibold text-[#111111]">
                  {portal === 'owner'
                    ? 'User 1 Portal — Lost Item Owner'
                    : 'User 2 Portal — Found Item Reporter'}
                </p>
                <p className="text-[11px] text-[#4A453C]">
                  Signed in (Tab Session): <strong>{session.username}</strong>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="hidden md:inline-flex items-center gap-1.5 rounded-full border border-[#D8CFC0] bg-white px-2.5 py-1 text-xs font-semibold text-[#111111]">
                <Radio className="h-3.5 w-3.5 text-[#111111]" aria-hidden={true} />
                Cross-Tab Live Sync
              </span>

              <a
                href={counterpartUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#C9BFA9] bg-white px-3 py-1.5 text-xs font-semibold text-[#111111] hover:bg-[#EAE2D3] transition-colors"
              >
                <span>{counterpartLabel}</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden={true} />
              </a>

              <a
                href="#portal-notifications"
                aria-label={`${unreadCount} unread portal notifications`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#C9BFA9] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#111111] hover:bg-[#EAE2D3]"
              >
                <Bell className="h-4 w-4 text-[#111111]" aria-hidden={true} />
                <span>{unreadCount}</span>
              </a>

              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#111111] px-3 py-1.5 text-xs font-semibold text-[#F3EEE3] hover:bg-[#2A2620] transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden={true} />
                <span>Logout</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Instant In-App Cross-Tab Toast Notification */}
      {liveToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 max-w-sm rounded-2xl border border-[#111111]/25 bg-[#FAF7F0] p-4 shadow-xl animate-fade-slide-up space-y-1.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-[#111111] shrink-0" aria-hidden={true} />
              <p className="text-sm font-semibold text-[#111111]">{liveToast.title}</p>
            </div>
            <button
              type="button"
              onClick={onDismissToast}
              className="text-xs font-semibold text-[#4A453C] hover:text-[#111111]"
            >
              Dismiss
            </button>
          </div>
          <p className="text-xs text-[#4A453C]">{liveToast.message}</p>
        </div>
      )}

      <main
        id="portal-main"
        className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6"
      >
        {children}
      </main>

      <footer className="border-t border-[#D8CFC0] bg-[#FAF7F0] mt-auto">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-4 text-xs text-[#4A453C]">
          <p className="font-semibold text-[#111111]">
            Drishti — The Vision and Intelligence | See Beyond. Find What Matters.
          </p>
        </div>
      </footer>
    </div>
  );
}
