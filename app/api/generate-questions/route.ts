import { NextResponse } from 'next/server';
import {
  GeminiServiceError,
  generateStructuredGeminiJson,
} from '@/lib/ai/gemini-client';
import {
  GENERATE_QUESTIONS_RESPONSE_SCHEMA,
  GENERATE_QUESTIONS_SYSTEM_INSTRUCTION,
  wrapUntrustedInput,
} from '@/lib/ai/prompts';
import { checkRateLimit, getClientIdentifier } from '@/lib/ai/rate-limit';
import {
  GenerateQuestionsRequestSchema,
  GenerateQuestionsResponseSchema,
} from '@/lib/validation/schemas';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const clientKey = `questions:${getClientIdentifier(request)}`;
  const rate = checkRateLimit(clientKey, 25, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'RATE_LIMITED',
          message: `Too many verification question requests. Please retry after ${rate.retryAfterSeconds} seconds.`,
        },
      },
      {
        status: 429,
        headers: { 'Retry-After': String(rate.retryAfterSeconds) },
      }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: { code: 'INVALID_JSON', message: 'Request body must be valid JSON.' },
      },
      { status: 400 }
    );
  }

  const parsed = GenerateQuestionsRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'INVALID_REQUEST',
          message: 'Please supply valid item details and sufficient private distinguishing evidence.',
        },
      },
      { status: 400 }
    );
  }

  try {
    const prompt = [
      'Generate 1 to 3 non-leading ownership verification questions based strictly on the private finder evidence below. Never reveal the private answers inside the questions.',
      wrapUntrustedInput('item_name', parsed.data.itemName),
      wrapUntrustedInput('category', parsed.data.category),
      wrapUntrustedInput('public_description', parsed.data.publicDescription),
      wrapUntrustedInput('private_finder_evidence', parsed.data.privateEvidence),
    ].join('\n\n');

    const result = await generateStructuredGeminiJson({
      systemInstruction: GENERATE_QUESTIONS_SYSTEM_INSTRUCTION,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      responseSchema: GENERATE_QUESTIONS_RESPONSE_SCHEMA,
      validator: GenerateQuestionsResponseSchema,
      timeoutMs: 25_000,
    });

    return NextResponse.json(
      {
        ok: true,
        data: {
          ...result.data,
          model: result.model,
          durationMs: result.durationMs,
        },
      },
      { status: 200 }
    );
  } catch (err) {
    if (err instanceof GeminiServiceError) {
      return NextResponse.json(
        { ok: false, error: { code: err.code, message: err.message } },
        { status: err.statusCode }
      );
    }
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Unable to generate ownership verification questions.',
        },
      },
      { status: 500 }
    );
  }
}
