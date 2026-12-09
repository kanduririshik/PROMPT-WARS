import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Type } from '@google/genai';
import { z } from 'zod';

const generateContentMock = vi.fn();

vi.mock('@google/genai', async () => {
  const actual = await vi.importActual<typeof import('@google/genai')>('@google/genai');
  return {
    ...actual,
    GoogleGenAI: class MockGoogleGenAI {
      private apiKey: string;
      public models = {
        generateContent: (args: unknown) => generateContentMock(this.apiKey, args),
      };
      constructor(opts: { apiKey: string }) {
        this.apiKey = opts.apiKey;
      }
    },
  };
});

import {
  GeminiServiceError,
  generateStructuredGeminiJson,
  getConfiguredGeminiKeyCount,
  getConfiguredGeminiKeys,
  resetGeminiKeyCooldowns,
} from '@/lib/ai/gemini-client';

describe('Gemini Automatic Multi-Key Failover', () => {
  const origPrimary = process.env.GEMINI_API_KEY;
  const origBackup = process.env.GEMINI_BACKUP_API_KEYS;

  beforeEach(() => {
    vi.clearAllMocks();
    resetGeminiKeyCooldowns();
  });

  afterEach(() => {
    process.env.GEMINI_API_KEY = origPrimary;
    process.env.GEMINI_BACKUP_API_KEYS = origBackup;
    resetGeminiKeyCooldowns();
  });

  it('collects deduplicated primary and backup keys while preserving order', () => {
    process.env.GEMINI_API_KEY = 'primary-key';
    process.env.GEMINI_BACKUP_API_KEYS =
      'backup-1, primary-key, backup-2\nbackup-3, , backup-2';

    expect(getConfiguredGeminiKeys()).toEqual([
      'primary-key',
      'backup-1',
      'backup-2',
      'backup-3',
    ]);
    expect(getConfiguredGeminiKeyCount()).toBe(4);
  });

  it('automatically switches to backup key when primary credits/quota finish (429 RESOURCE_EXHAUSTED)', async () => {
    process.env.GEMINI_API_KEY = 'exhausted-primary';
    process.env.GEMINI_BACKUP_API_KEYS = 'healthy-backup-1,healthy-backup-2';

    generateContentMock.mockImplementation(async (apiKey: string) => {
      if (apiKey === 'exhausted-primary') {
        throw new Error('429 RESOURCE_EXHAUSTED: Quota exceeded for quota metric');
      }
      return { text: JSON.stringify({ ok: true, used: 'backup' }) };
    });

    const schema = {
      type: Type.OBJECT,
      properties: { ok: { type: Type.BOOLEAN }, used: { type: Type.STRING } },
      required: ['ok', 'used'],
    };
    const validator = z.object({ ok: z.boolean(), used: z.string() });

    // First call hits exhausted primary, fails over immediately to healthy-backup-1
    const first = await generateStructuredGeminiJson({
      systemInstruction: 'Return ok JSON',
      contents: [{ role: 'user', parts: [{ text: 'ping' }] }],
      responseSchema: schema,
      validator,
      maxRetries: 0,
    });

    expect(first.data).toEqual({ ok: true, used: 'backup' });
    expect(first.keySlotUsed).toBe(2);
    expect(generateContentMock).toHaveBeenCalledTimes(2);
    expect(generateContentMock.mock.calls[0]?.[0]).toBe('exhausted-primary');
    expect(generateContentMock.mock.calls[1]?.[0]).toBe('healthy-backup-1');

    // Second call skips the cooled-down primary and goes straight to healthy-backup-1
    generateContentMock.mockClear();
    const second = await generateStructuredGeminiJson({
      systemInstruction: 'Return ok JSON',
      contents: [{ role: 'user', parts: [{ text: 'ping2' }] }],
      responseSchema: schema,
      validator,
      maxRetries: 0,
    });

    expect(second.keySlotUsed).toBe(2);
    expect(generateContentMock).toHaveBeenCalledTimes(1);
    expect(generateContentMock.mock.calls[0]?.[0]).toBe('healthy-backup-1');
  });

  it('chains through multiple exhausted backup keys before throwing if every key fails', async () => {
    process.env.GEMINI_API_KEY = 'key-1';
    process.env.GEMINI_BACKUP_API_KEYS = 'key-2,key-3';

    generateContentMock.mockRejectedValue(new Error('429 Quota limit exceeded'));

    await expect(
      generateStructuredGeminiJson({
        systemInstruction: 'Return ok',
        contents: [{ role: 'user', parts: [{ text: 'test' }] }],
        responseSchema: {
          type: Type.OBJECT,
          properties: { ok: { type: Type.BOOLEAN } },
          required: ['ok'],
        },
        validator: z.object({ ok: z.boolean() }),
        maxRetries: 0,
      })
    ).rejects.toBeInstanceOf(GeminiServiceError);

    expect(generateContentMock.mock.calls.map((c) => c[0])).toEqual([
      'key-1',
      'key-2',
      'key-3',
    ]);
  });
});
