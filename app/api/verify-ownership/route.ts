import { NextResponse } from 'next/server';
import {
  handleGeminiRouteError,
  methodNotAllowedResponse,
  validateSecuredJsonPost,
} from '@/lib/ai/api-security';
import { generateStructuredGeminiJson } from '@/lib/ai/gemini-client';
import {
  VERIFY_OWNERSHIP_RESPONSE_SCHEMA,
  VERIFY_OWNERSHIP_SYSTEM_INSTRUCTION,
  wrapUntrustedInput,
} from '@/lib/ai/prompts';
import {
  OwnershipAssessmentResultSchema,
  VerifyOwnershipRequestSchema,
} from '@/lib/validation/schemas';

export const runtime = 'nodejs';

export async function GET() {
  return methodNotAllowedResponse();
}

export async function PUT() {
  return methodNotAllowedResponse();
}

export async function DELETE() {
  return methodNotAllowedResponse();
}

export async function POST(request: Request) {
  const validated = await validateSecuredJsonPost({
    request,
    ratePrefix: 'verify',
    maxRequestsPerMinute: 25,
    maxBodyChars: 12_288,
    schema: VerifyOwnershipRequestSchema,
    invalidMessage: 'Please provide valid verification questions and claimant answers.',
  });
  if (!validated.ok) return validated.response;

  try {
    const qaBlocks = validated.data.questionsAndAnswers
      .map(
        (qa, idx) =>
          `Question ${idx + 1}: ${wrapUntrustedInput(`question_${idx + 1}`, qa.question)}\nClaimant Answer ${idx + 1}: ${wrapUntrustedInput(`answer_${idx + 1}`, qa.answer)}`
      )
      .join('\n\n');

    const prompt = [
      'Assess whether the claimant responses align with the private finder evidence. Never leak expected private answers in public_summary. Always require human reviewer confirmation.',
      wrapUntrustedInput('item_name', validated.data.itemName),
      wrapUntrustedInput('private_finder_evidence', validated.data.privateEvidence),
      qaBlocks,
    ].join('\n\n');

    const result = await generateStructuredGeminiJson({
      systemInstruction: VERIFY_OWNERSHIP_SYSTEM_INSTRUCTION,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      responseSchema: VERIFY_OWNERSHIP_RESPONSE_SCHEMA,
      validator: OwnershipAssessmentResultSchema,
      timeoutMs: 25_000,
    });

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
    return handleGeminiRouteError(
      err,
      'Unable to verify ownership responses right now.'
    );
  }
}
