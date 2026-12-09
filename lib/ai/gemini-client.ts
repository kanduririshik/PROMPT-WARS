import { GoogleGenAI, type ContentListUnion, type Schema } from '@google/genai';
import type { ZodType } from 'zod';

export type GeminiErrorCode =
  | 'AI_NOT_CONFIGURED'
  | 'AI_AUTH_FAILED'
  | 'AI_QUOTA_EXCEEDED'
  | 'AI_MODEL_UNAVAILABLE'
  | 'AI_TIMEOUT'
  | 'AI_INVALID_RESPONSE'
  | 'AI_PROVIDER_ERROR';

export class GeminiServiceError extends Error {
  public readonly code: GeminiErrorCode;
  public readonly statusCode: number;

  constructor(code: GeminiErrorCode, statusCode: number, message: string) {
    super(message);
    this.name = 'GeminiServiceError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

export const PROMPT_SCHEMA_VERSION = 'v2';

const KEY_EXHAUSTION_COOLDOWN_MS = 30 * 60_000;
const keyCooldownUntil = new Map<number, number>();

export function getConfiguredGeminiModel(): string {
  const configured = process.env.GEMINI_MODEL?.trim();
  return configured || 'gemini-3.5-flash-lite';
}

/**
 * Returns the deduplicated ordered list of server-side Gemini API keys:
 * [GEMINI_API_KEY, ...GEMINI_BACKUP_API_KEYS]. Never exposes keys to clients.
 */
export function getConfiguredGeminiKeys(): string[] {
  const ordered: string[] = [];
  const seen = new Set<string>();

  const pushKey = (raw: string | undefined) => {
    const trimmed = raw?.trim();
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    ordered.push(trimmed);
  };

  pushKey(process.env.GEMINI_API_KEY);

  const backupRaw = process.env.GEMINI_BACKUP_API_KEYS;
  if (backupRaw) {
    for (const part of backupRaw.split(/[,\r\n]+/)) {
      pushKey(part);
    }
  }

  return ordered;
}

export function getConfiguredGeminiKeyCount(): number {
  return getConfiguredGeminiKeys().length;
}

export function resetGeminiKeyCooldowns(): void {
  keyCooldownUntil.clear();
}

export function isGeminiConfigured(): boolean {
  return getConfiguredGeminiKeys().length > 0;
}

function classifyGeminiError(err: unknown): GeminiServiceError {
  if (err instanceof GeminiServiceError) {
    return err;
  }

  const rawMessage = err instanceof Error ? err.message : String(err);
  const lower = rawMessage.toLowerCase();

  if (
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('aborted')
  ) {
    return new GeminiServiceError(
      'AI_TIMEOUT',
      504,
      'The Gemini AI request timed out. Please retry in a moment.'
    );
  }

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthenticated') ||
    lower.includes('401') ||
    lower.includes('403')
  ) {
    return new GeminiServiceError(
      'AI_AUTH_FAILED',
      502,
      'Gemini API authentication failed on the server. Please check server credentials.'
    );
  }

  if (
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('credit') ||
    lower.includes('billing') ||
    lower.includes('429')
  ) {
    return new GeminiServiceError(
      'AI_QUOTA_EXCEEDED',
      429,
      'Gemini API quota or rate limit was reached. Please wait briefly and try again.'
    );
  }

  if (
    lower.includes('not_found') ||
    lower.includes('no longer available') ||
    lower.includes('model') && lower.includes('404')
  ) {
    return new GeminiServiceError(
      'AI_MODEL_UNAVAILABLE',
      502,
      `The configured Gemini model (${getConfiguredGeminiModel()}) is unavailable.`
    );
  }

  return new GeminiServiceError(
    'AI_PROVIDER_ERROR',
    502,
    'The Gemini AI service returned an unexpected error. Please try again.'
  );
}

function isTransientError(err: GeminiServiceError): boolean {
  return err.code === 'AI_PROVIDER_ERROR' || err.code === 'AI_TIMEOUT';
}

function shouldFailoverImmediately(err: GeminiServiceError): boolean {
  return (
    err.code === 'AI_QUOTA_EXCEEDED' ||
    err.code === 'AI_AUTH_FAILED' ||
    err.code === 'AI_PROVIDER_ERROR' ||
    err.code === 'AI_TIMEOUT'
  );
}

function getOrderedCandidateIndices(totalKeys: number): number[] {
  const now = Date.now();
  const ready: number[] = [];
  const cooling: number[] = [];

  for (let i = 0; i < totalKeys; i++) {
    const until = keyCooldownUntil.get(i) ?? 0;
    if (until <= now) {
      ready.push(i);
    } else {
      cooling.push(i);
    }
  }

  // Prefer active non-exhausted keys first, then fall back to oldest-cooled keys if all are in cooldown
  return ready.length > 0 ? ready : cooling.sort((a, b) => (keyCooldownUntil.get(a) ?? 0) - (keyCooldownUntil.get(b) ?? 0));
}

export interface StructuredGeminiRequest<T> {
  systemInstruction: string;
  contents: ContentListUnion;
  responseSchema: Schema;
  validator: ZodType<T>;
  timeoutMs?: number;
  maxRetries?: number;
  temperature?: number;
}

export async function generateStructuredGeminiJson<T>({
  systemInstruction,
  contents,
  responseSchema,
  validator,
  timeoutMs = 25_000,
  maxRetries = 1,
  temperature = 0.1,
  maxOutputTokens = 1024,
}: StructuredGeminiRequest<T> & { maxOutputTokens?: number }): Promise<{
  data: T;
  model: string;
  durationMs: number;
  keySlotUsed?: number;
}> {
  if (typeof window !== 'undefined' && typeof process?.versions?.node !== 'string') {
    throw new GeminiServiceError(
      'AI_NOT_CONFIGURED',
      500,
      'Gemini API execution is restricted exclusively to server-side handlers.'
    );
  }
  const keys = getConfiguredGeminiKeys();
  if (keys.length === 0) {
    throw new GeminiServiceError(
      'AI_NOT_CONFIGURED',
      503,
      'Gemini AI is not configured on this server (missing GEMINI_API_KEY).'
    );
  }

  const model = getConfiguredGeminiModel();
  const startedAt = Date.now();
  const candidateIndices = getOrderedCandidateIndices(keys.length);

  let lastError: GeminiServiceError | null = null;

  for (const keyIndex of candidateIndices) {
    const apiKey = keys[keyIndex]!;
    const client = new GoogleGenAI({ apiKey });

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const response = await Promise.race([
          client.models.generateContent({
            model,
            contents,
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema,
              temperature,
              maxOutputTokens,
            },
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Gemini request timed out')), timeoutMs)
          ),
        ]);

        const rawText = response.text;
        if (!rawText) {
          throw new GeminiServiceError(
            'AI_INVALID_RESPONSE',
            502,
            'Gemini returned an empty response.'
          );
        }

        let parsedJson: unknown;
        try {
          parsedJson = JSON.parse(rawText);
        } catch {
          throw new GeminiServiceError(
            'AI_INVALID_RESPONSE',
            502,
            'Gemini returned malformed JSON output.'
          );
        }

        const validated = validator.safeParse(parsedJson);
        if (!validated.success) {
          throw new GeminiServiceError(
            'AI_INVALID_RESPONSE',
            502,
            'Gemini response did not conform to the expected structured schema.'
          );
        }

        // Clear any expired cooldown on successful use
        keyCooldownUntil.delete(keyIndex);

        return {
          data: validated.data,
          model,
          durationMs: Date.now() - startedAt,
          keySlotUsed: keyIndex + 1,
        };
      } catch (err) {
        const classified = classifyGeminiError(err);
        lastError = classified;

        if (
          classified.code === 'AI_QUOTA_EXCEEDED' ||
          classified.code === 'AI_AUTH_FAILED'
        ) {
          keyCooldownUntil.set(keyIndex, Date.now() + KEY_EXHAUSTION_COOLDOWN_MS);
          // Immediately rotate to next configured backup key instead of failing or sleeping
          break;
        }

        if (attempt < maxRetries && isTransientError(classified)) {
          await new Promise((r) => setTimeout(r, 700));
          continue;
        }

        if (shouldFailoverImmediately(classified)) {
          break;
        }

        throw classified;
      }
    }
  }

  throw (
    lastError ??
    new GeminiServiceError('AI_PROVIDER_ERROR', 502, 'Failed to obtain response from Gemini.')
  );
}
