import { NextResponse } from 'next/server';
import {
  handleGeminiRouteError,
  methodNotAllowedResponse,
  validateSecuredJsonPost,
} from '@/lib/ai/api-security';
import { generateStructuredGeminiJson } from '@/lib/ai/gemini-client';
import {
  GENERATE_QUESTIONS_RESPONSE_SCHEMA,
  GENERATE_QUESTIONS_SYSTEM_INSTRUCTION,
  wrapUntrustedInput,
} from '@/lib/ai/prompts';
import {
  GenerateQuestionsRequestSchema,
  GenerateQuestionsResponseSchema,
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
    ratePrefix: 'questions',
    maxRequestsPerMinute: 25,
    maxBodyChars: 8192,
    schema: GenerateQuestionsRequestSchema,
    invalidMessage: 'Please supply valid item details and sufficient private distinguishing evidence.',
  });
  if (!validated.ok) return validated.response;

  try {
    const prompt = [
      'Generate 1 to 3 non-leading ownership verification questions based strictly on the private finder evidence below. Never reveal the private answers inside the questions.',
      wrapUntrustedInput('item_name', validated.data.itemName),
      wrapUntrustedInput('category', validated.data.category),
      wrapUntrustedInput('public_description', validated.data.publicDescription),
      wrapUntrustedInput('private_finder_evidence', validated.data.privateEvidence),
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
    return handleGeminiRouteError(
      err,
      'Unable to generate ownership verification questions.'
    );
  }
}
