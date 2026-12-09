'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import { Bot, Loader2, Send, Sparkles, X } from 'lucide-react';

interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  action?: 'none' | 'open_owner_portal' | 'open_finder_portal';
}

const STARTER_PROMPTS = [
  'How do I find my lost item?',
  'How does Gemini check if two photos are the same product?',
  'How does ownership verification work?',
];

export function FloatingChatbot() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const msgSeqRef = useRef(1);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'assistant',
      text: 'Hi! I am Drishti AI Assistant. Ask me how to report a lost or found item, compare two photos, or verify ownership.',
      action: 'none',
    },
  ]);

  const nextId = (prefix: string) => {
    msgSeqRef.current += 1;
    return `${prefix}-${msgSeqRef.current}`;
  };

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = {
      id: nextId('u'),
      sender: 'user',
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: trimmed }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setMessages((prev) => [
          ...prev,
          {
            id: nextId('a'),
            sender: 'assistant',
            text:
              json?.error?.message ??
              'Unable to reach Gemini right now. Please try again shortly.',
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: nextId('a'),
            sender: 'assistant',
            text: String(json.data.reply),
            action: json.data.suggestedAction,
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: nextId('a'),
          sender: 'assistant',
          text: 'Network error contacting Drishti AI Assistant. Please retry.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-3">
      {open && (
        <section
          aria-label="Drishti AI Assistant Chat"
          className="w-[min(92vw,360px)] rounded-2xl border border-[#111111]/25 bg-[#FAF7F0] shadow-[0_18px_40px_rgb(17,17,17,0.16)] overflow-hidden flex flex-col"
        >
          <div className="bg-[#111111] text-[#F3EEE3] px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 shrink-0" aria-hidden={true} />
              <div>
                <h2 className="text-sm font-semibold leading-tight tracking-wide">
                  Drishti AI Assistant
                </h2>
                <p className="text-[11px] text-[#DED6C6]">Powered by Google Gemini</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close AI chatbot"
              className="rounded-lg p-1 text-[#DED6C6] hover:bg-[#2A2620] hover:text-[#F3EEE3]"
            >
              <X className="h-4 w-4" aria-hidden={true} />
            </button>
          </div>

          <div className="p-3 max-h-72 overflow-y-auto space-y-2.5 bg-[#F3EEE3]">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${
                  m.sender === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`rounded-xl px-3 py-2 text-xs leading-relaxed max-w-[85%] ${
                    m.sender === 'user'
                      ? 'bg-[#111111] text-[#F3EEE3]'
                      : 'bg-white border border-[#D8CFC0] text-[#111111]'
                  }`}
                >
                  <p>{m.text}</p>
                  {m.action === 'open_owner_portal' && (
                    <Link
                      href="/owner?autologin=user1"
                      className="mt-2 inline-block rounded-lg bg-[#111111] px-2.5 py-1 text-[11px] font-semibold text-[#F3EEE3] hover:bg-[#2A2620]"
                    >
                      Open User 1 (Owner) Portal
                    </Link>
                  )}
                  {m.action === 'open_finder_portal' && (
                    <Link
                      href="/finder?autologin=user2"
                      className="mt-2 inline-block rounded-lg bg-[#111111] px-2.5 py-1 text-[11px] font-semibold text-[#F3EEE3] hover:bg-[#2A2620]"
                    >
                      Open User 2 (Finder) Portal
                    </Link>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex items-center gap-1.5 text-xs text-[#111111] px-1">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden={true} />
                <span>Thinking...</span>
              </div>
            )}
          </div>

          <div className="px-3 py-2 border-t border-[#D8CFC0] bg-[#FAF7F0] flex flex-wrap gap-1.5">
            {STARTER_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => void sendMessage(q)}
                className="rounded-full border border-[#C9BFA9] bg-white px-2.5 py-1 text-[11px] font-medium text-[#111111] hover:bg-[#EAE2D3]"
              >
                {q}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="p-2.5 border-t border-[#D8CFC0] bg-[#FAF7F0] flex gap-2"
          >
            <input
              type="text"
              aria-label="Ask Drishti AI Assistant"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask Drishti..."
              className="flex-1 rounded-lg border border-[#C9BFA9] bg-white px-3 py-1.5 text-xs text-[#111111]"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send message to Drishti AI"
              className="inline-flex items-center justify-center rounded-lg bg-[#111111] px-3 py-1.5 text-[#F3EEE3] hover:bg-[#2A2620] disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" aria-hidden={true} />
            </button>
          </form>
        </section>
      )}

      {/* Jumping / Bouncing AI Chatbot Launcher Button */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={open ? 'Close Drishti AI Chatbot' : 'Open Drishti AI Chatbot'}
        className={`group inline-flex items-center gap-2 rounded-full bg-[#111111] px-4 py-3 text-[#F3EEE3] shadow-[0_10px_28px_rgb(17,17,17,0.28)] border border-[#F3EEE3]/35 hover:bg-[#2A2620] transition-colors ${
          open ? '' : 'animate-chatbot-bounce'
        }`}
      >
        <Bot className="h-6 w-6 shrink-0" aria-hidden={true} />
        <span className="text-xs font-semibold pr-1 hidden sm:inline tracking-wide">
          Drishti AI
        </span>
      </button>
    </div>
  );
}
