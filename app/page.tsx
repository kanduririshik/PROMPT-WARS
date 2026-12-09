'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  ExternalLink,
  KeyRound,
  LogIn,
  MapPin,
  PackageCheck,
  SearchCheck,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { DrishtiLogo } from '@/components/DrishtiLogo';

const FloatingChatbot = dynamic(
  () => import('@/components/FloatingChatbot').then((m) => m.FloatingChatbot),
  { ssr: false }
);
import {
  authenticateDemoCredentials,
  quickLoginForPortal,
  setTabSession,
} from '@/lib/storage/session';
import type { PortalType } from '@/types/drishti';

const WORKFLOW_PILLS = [
  { icon: Sparkles, label: 'Gemini Vision' },
  { icon: SearchCheck, label: 'Auto Matching' },
  { icon: ShieldCheck, label: 'Ownership Check' },
  { icon: MapPin, label: 'Live Recovery Map' },
];

export default function LandingPage() {
  const router = useRouter();
  const [showPortalChooser, setShowPortalChooser] = useState(false);

  const [u1User, setU1User] = useState('user1');
  const [u1Pass, setU1Pass] = useState('demo123');
  const [u1Error, setU1Error] = useState<string | null>(null);

  const [u2User, setU2User] = useState('user2');
  const [u2Pass, setU2Pass] = useState('demo123');
  const [u2Error, setU2Error] = useState<string | null>(null);

  const handleLoginSubmit = (e: React.FormEvent, portal: PortalType) => {
    e.preventDefault();
    if (portal === 'owner') {
      setU1Error(null);
      const auth = authenticateDemoCredentials(u1User, u1Pass, 'owner');
      if (!auth.ok) {
        setU1Error(auth.error);
        return;
      }
      setTabSession(auth.session);
      router.push('/owner');
    } else {
      setU2Error(null);
      const auth = authenticateDemoCredentials(u2User, u2Pass, 'finder');
      if (!auth.ok) {
        setU2Error(auth.error);
        return;
      }
      setTabSession(auth.session);
      router.push('/finder');
    }
  };

  const handleQuickLogin = (portal: PortalType) => {
    quickLoginForPortal(portal);
    router.push(portal === 'owner' ? '/owner' : '/finder');
  };

  const handleOpenBothPortals = () => {
    window.open('/finder?autologin=user2', '_blank', 'noopener');
    quickLoginForPortal('owner');
    router.push('/owner?autologin=user1');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F3EEE3] text-[#111111]">
      <a
        href="#main-landing"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-[#111111] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[#F3EEE3]"
      >
        Skip to portal selection
      </a>

      {/* Clean Editorial Header (#F3EEE3 & #111111) */}
      <header className="border-b border-[#D8CFC0] bg-[#FAF7F0]/95 backdrop-blur-xs">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <DrishtiLogo size={42} />
            <div>
              <p className="text-xl sm:text-2xl font-semibold tracking-tight text-[#111111]">
                DRISHTI
              </p>
              <p className="text-xs italic text-[#4A453C]">
                The Vision and Intelligence — See Beyond. Find What Matters.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {showPortalChooser ? (
              <button
                type="button"
                onClick={() => setShowPortalChooser(false)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#C9BFA9] bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-[#111111] hover:bg-[#EAE2D3] transition-all duration-200"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden={true} />
                <span>Back to Home</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowPortalChooser(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#C9BFA9] bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-[#111111] hover:bg-[#EAE2D3] transition-all duration-200"
              >
                <LogIn className="h-4 w-4" aria-hidden={true} />
                <span>Login</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleOpenBothPortals}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#111111] px-4 py-2 text-xs sm:text-sm font-semibold text-[#F3EEE3] shadow-xs hover:bg-[#2A2620] transition-all duration-200"
            >
              <ExternalLink className="h-4 w-4" aria-hidden={true} />
              <span>Open Both Portals</span>
            </button>
          </div>
        </div>
      </header>

      <main
        id="main-landing"
        className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-10 flex flex-col justify-center"
      >
        {!showPortalChooser ? (
          /* Stage 1: Animated Main Drishti Logo Showcase + Smooth Login CTA */
          <section
            aria-label="Drishti Welcome Hero"
            className="mx-auto w-full max-w-3xl text-center space-y-8 py-6"
          >
            {/* Central Animated Logo Frame */}
            <div className="relative mx-auto inline-flex flex-col items-center justify-center rounded-3xl border border-[#111111]/15 bg-[#FAF7F0] px-12 py-11 shadow-[0_14px_40px_rgb(17,17,17,0.07)] animate-smooth-stagger-1 overflow-hidden">
              <div
                aria-hidden={true}
                className="pointer-events-none absolute inset-x-8 h-0.5 bg-gradient-to-r from-transparent via-[#111111]/55 to-transparent animate-scan-sweep"
              />
              <DrishtiLogo size={116} animated={true} />
            </div>

            {/* Brand Headline & Supporting Text */}
            <div className="space-y-3 animate-smooth-stagger-2">
              <h1 className="text-4xl sm:text-6xl font-semibold tracking-tight text-[#111111]">
                DRISHTI
              </h1>
              <p className="text-lg sm:text-xl italic font-medium text-[#3A352E]">
                The Vision and Intelligence — See Beyond. Find What Matters.
              </p>
              <p className="mx-auto max-w-2xl text-base sm:text-lg text-[#4A453C] leading-relaxed">
                An intelligent connection between lost belongings and the people who find them. Submit a photo or description, let Gemini AI compare candidates automatically, verify ownership safely, and coordinate handover.
              </p>
            </div>

            {/* Smooth Animated Capability Pills */}
            <div className="flex flex-wrap items-center justify-center gap-2.5 animate-smooth-stagger-3">
              {WORKFLOW_PILLS.map((pill) => {
                const Icon = pill.icon;
                return (
                  <span
                    key={pill.label}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#C9BFA9] bg-[#FAF7F0] px-4 py-1.5 text-xs font-semibold text-[#111111] shadow-xs transition-transform duration-200 hover:-translate-y-0.5"
                  >
                    <Icon className="h-3.5 w-3.5 text-[#111111]" aria-hidden={true} />
                    <span>{pill.label}</span>
                  </span>
                );
              })}
            </div>

            {/* Primary Login Trigger (asks which portal to enter) */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2 animate-smooth-stagger-4">
              <button
                type="button"
                onClick={() => setShowPortalChooser(true)}
                className="inline-flex items-center gap-2 rounded-2xl bg-[#111111] px-8 py-4 text-base font-semibold text-[#F3EEE3] shadow-[0_12px_28px_rgb(17,17,17,0.18)] hover:bg-[#2A2620] hover:-translate-y-0.5 transition-all duration-200"
              >
                <LogIn className="h-5 w-5" aria-hidden={true} />
                <span>Login &amp; Choose Portal</span>
                <ArrowRight className="h-5 w-5" aria-hidden={true} />
              </button>
              <button
                type="button"
                onClick={handleOpenBothPortals}
                className="inline-flex items-center gap-2 rounded-2xl border border-[#111111]/30 bg-white px-6 py-4 text-sm sm:text-base font-semibold text-[#111111] hover:bg-[#FAF7F0] hover:-translate-y-0.5 transition-all duration-200"
              >
                <Camera className="h-5 w-5 text-[#111111]" aria-hidden={true} />
                <span>Open Both Demo Portals</span>
              </button>
            </div>
          </section>
        ) : (
          /* Stage 2: Smooth Portal Chooser after clicking Login */
          <div className="space-y-8">
            <section className="text-center max-w-2xl mx-auto space-y-2 animate-smooth-stagger-1">
              <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#111111]">
                Which Portal Would You Like to Log In To?
              </h1>
              <p className="text-base text-[#4A453C]">
                Choose <strong>User 1 Portal</strong> to report a lost item, or{' '}
                <strong>User 2 Portal</strong> to report an item you found and trigger automatic Gemini matching.
              </p>
            </section>

            {/* Central Two-Portal Selection Cards */}
            <section
              aria-label="Portal Selection"
              className="grid grid-cols-1 lg:grid-cols-2 gap-6 max-w-6xl mx-auto"
            >
              {/* User 1 Portal Card */}
              <article className="rounded-3xl border border-[#111111]/15 bg-[#FAF7F0] p-7 shadow-[0_10px_32px_rgb(17,17,17,0.06)] hover:shadow-[0_16px_42px_rgb(17,17,17,0.1)] hover:-translate-y-0.5 transition-all duration-300 space-y-5 animate-smooth-stagger-2">
                <div className="flex items-center gap-3.5">
                  <div className="rounded-2xl border border-[#111111]/15 bg-white p-3 text-[#111111]">
                    <ShieldAlert className="h-6 w-6" aria-hidden={true} />
                  </div>
                  <div>
                    <span className="text-xs font-semibold uppercase tracking-widest text-[#4A453C]">
                      User 1 Portal
                    </span>
                    <h2 className="text-xl font-semibold text-[#111111]">
                      Lost Item Owner — Find My Lost Item
                    </h2>
                  </div>
                </div>

                <p className="text-sm text-[#4A453C] leading-relaxed">
                  Report your missing belongings and let Drishti automatically search for potential matches and verify ownership.
                </p>

                <div className="rounded-xl border border-[#D8CFC0] bg-white p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#111111]">
                    <KeyRound className="h-3.5 w-3.5 text-[#111111]" aria-hidden={true} />
                    Portal Credentials:
                  </span>
                  <span className="font-mono text-[#111111]">
                    username: <strong>user1</strong> | password: <strong>demo123</strong>
                  </span>
                </div>

                <form
                  onSubmit={(e) => handleLoginSubmit(e, 'owner')}
                  className="space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="u1-username"
                        className="block text-xs font-semibold text-[#111111] mb-1"
                      >
                        Username
                      </label>
                      <input
                        id="u1-username"
                        type="text"
                        required
                        value={u1User}
                        onChange={(e) => setU1User(e.target.value)}
                        className="w-full rounded-xl border border-[#C9BFA9] bg-white px-3 py-2 text-sm text-[#111111]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="u1-password"
                        className="block text-xs font-semibold text-[#111111] mb-1"
                      >
                        Password
                      </label>
                      <input
                        id="u1-password"
                        type="password"
                        required
                        value={u1Pass}
                        onChange={(e) => setU1Pass(e.target.value)}
                        className="w-full rounded-xl border border-[#C9BFA9] bg-white px-3 py-2 text-sm text-[#111111]"
                      />
                    </div>
                  </div>

                  {u1Error && (
                    <div
                      role="alert"
                      className="flex items-start gap-1.5 rounded-xl border border-red-300 bg-red-50 p-2.5 text-xs text-red-900"
                    >
                      <AlertCircle className="h-4 w-4 shrink-0" aria-hidden={true} />
                      <span>{u1Error}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#111111] px-4 py-2.5 text-sm font-semibold text-[#F3EEE3] hover:bg-[#2A2620] transition-colors"
                    >
                      <span>Find My Lost Item</span>
                      <ArrowRight className="h-4 w-4" aria-hidden={true} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickLogin('owner')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#C9BFA9] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#111111] hover:bg-[#EAE2D3] transition-colors"
                    >
                      Quick Sign In (User 1)
                    </button>
                    <a
                      href="/owner?autologin=user1"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#111111] hover:underline ml-auto"
                    >
                      <span>Open in New Tab</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden={true} />
                    </a>
                  </div>
                </form>
              </article>

              {/* User 2 Portal Card */}
              <article className="rounded-3xl border border-[#111111]/15 bg-[#FAF7F0] p-7 shadow-[0_10px_32px_rgb(17,17,17,0.06)] hover:shadow-[0_16px_42px_rgb(17,17,17,0.1)] hover:-translate-y-0.5 transition-all duration-300 space-y-5 animate-smooth-stagger-3">
                <div className="flex items-center gap-3.5">
                  <div className="rounded-2xl bg-[#111111] p-3 text-[#F3EEE3]">
                    <PackageCheck className="h-6 w-6" aria-hidden={true} />
                  </div>
                  <div>
                    <span className="text-xs font-semibold uppercase tracking-widest text-[#4A453C]">
                      User 2 Portal
                    </span>
                    <h2 className="text-xl font-semibold text-[#111111]">
                      Found Item Reporter — Report a Found Item
                    </h2>
                  </div>
                </div>

                <p className="text-sm text-[#4A453C] leading-relaxed">
                  Report an item you found using live camera or photo upload and let Drishti AI Detective identify its rightful owner.
                </p>

                <div className="rounded-xl border border-[#D8CFC0] bg-white p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#111111]">
                    <KeyRound className="h-3.5 w-3.5 text-[#111111]" aria-hidden={true} />
                    Portal Credentials:
                  </span>
                  <span className="font-mono text-[#111111]">
                    username: <strong>user2</strong> | password: <strong>demo123</strong>
                  </span>
                </div>

                <form
                  onSubmit={(e) => handleLoginSubmit(e, 'finder')}
                  className="space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="u2-username"
                        className="block text-xs font-semibold text-[#111111] mb-1"
                      >
                        Username
                      </label>
                      <input
                        id="u2-username"
                        type="text"
                        required
                        value={u2User}
                        onChange={(e) => setU2User(e.target.value)}
                        className="w-full rounded-xl border border-[#C9BFA9] bg-white px-3 py-2 text-sm text-[#111111]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="u2-password"
                        className="block text-xs font-semibold text-[#111111] mb-1"
                      >
                        Password
                      </label>
                      <input
                        id="u2-password"
                        type="password"
                        required
                        value={u2Pass}
                        onChange={(e) => setU2Pass(e.target.value)}
                        className="w-full rounded-xl border border-[#C9BFA9] bg-white px-3 py-2 text-sm text-[#111111]"
                      />
                    </div>
                  </div>

                  {u2Error && (
                    <div
                      role="alert"
                      className="flex items-start gap-1.5 rounded-xl border border-red-300 bg-red-50 p-2.5 text-xs text-red-900"
                    >
                      <AlertCircle className="h-4 w-4 shrink-0" aria-hidden={true} />
                      <span>{u2Error}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#111111] px-4 py-2.5 text-sm font-semibold text-[#F3EEE3] hover:bg-[#2A2620] transition-colors"
                    >
                      <span>Report a Found Item</span>
                      <ArrowRight className="h-4 w-4" aria-hidden={true} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickLogin('finder')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#C9BFA9] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#111111] hover:bg-[#EAE2D3] transition-colors"
                    >
                      Quick Sign In (User 2)
                    </button>
                    <a
                      href="/finder?autologin=user2"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#111111] hover:underline ml-auto"
                    >
                      <span>Open in New Tab</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden={true} />
                    </a>
                  </div>
                </form>
              </article>
            </section>
          </div>
        )}
      </main>

      <footer className="border-t border-[#D8CFC0] bg-[#FAF7F0] mt-auto">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-4 text-xs text-[#4A453C] flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold text-[#111111]">
            Drishti — The Vision and Intelligence | See Beyond. Find What Matters.
          </p>
        </div>
      </footer>

      <FloatingChatbot />
    </div>
  );
}
