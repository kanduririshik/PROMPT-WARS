import { NextResponse } from 'next/server';
import {
  GeminiServiceError,
  generateStructuredGeminiJson,
} from '@/lib/ai/gemini-client';
import {
  VERIFY_OWNERSHIP_RESPONSE_SCHEMA,
  VERIFY_OWNERSHIP_SYSTEM_INSTRUCTION,
  wrapUntrustedInput,
} from '@/lib/ai/prompts';
import { checkRateLimit, getClientIdentifier } from '@/lib/ai/rate-limit';
import {
  OwnershipAssessmentResultSchema,
  VerifyOwnershipRequestSchema,
} from '@/lib/validation/schemas';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const clientKey = `verify:${getClientIdentifier(request)}`;
  const rate = checkRateLimit(clientKey, 25, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'RATE_LIMITED',
          message: `Too many ownership verification requests. Please retry after ${rate.retryAfterSeconds} seconds.`,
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

  const parsed = VerifyOwnershipRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'INVALID_REQUEST',
          message: 'Please provide valid verification questions and claimant answers.',
        },
      },
      { status: 400 }
    );
  }

  try {
    const qaBlocks = parsed.data.questionsAndAnswers
      .map(
        (qa, idx) =>
          `Question ${idx + 1}: ${wrapUntrustedInput(`question_${idx + 1}`, qa.question)}\nClaimant Answer ${idx + 1}: ${wrapUntrustedInput(`answer_${idx + 1}`, qa.answer)}`
      )
      .join('\n\n');

    const prompt = [
      'Assess whether the claimant responses align with the private finder evidence. Never leak expected private answers in public_summary. Always require human reviewer confirmation.',
      wrapUntrustedInput('item_name', parsed.data.itemName),
      wrapUntrustedInput('private_finder_evidence', parsed.data.privateEvidence),
      qaBlocks,
    ].join('\n\n');

    const result = await generateStructuredGeminiJson({
      systemInstruction: VERIFY_OWNERSHIP_SYSTEM_INSTRUCTION,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      responseSchema: VERIFY_OWNERSHIP_RESPONSE_SCHEMA,
      validator: OwnershipAssessmentResultSchema,
      timeoutMs: 25_000,
    });

    // Enforce safety policy: always require human reviewer confirmation
    const safeAssessment = {
      ...result.data,
      requires_reviewer_assessment: true,
    };

    return NextResponse.json(
      {
        ok: true,
        data: {
          assessment: safeAssessment,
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
          message: 'Unable to verify ownership responses right now.',
        },
      },
      { status: 500 }
    );
  }
}
