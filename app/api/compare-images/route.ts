import { NextResponse } from 'next/server';
import {
  GeminiServiceError,
  generateStructuredGeminiJson,
} from '@/lib/ai/gemini-client';
import {
  COMPARE_IMAGES_RESPONSE_SCHEMA,
  COMPARE_IMAGES_SYSTEM_INSTRUCTION,
  wrapUntrustedInput,
} from '@/lib/ai/prompts';
import { checkRateLimit, getClientIdentifier } from '@/lib/ai/rate-limit';
import { decodeAndValidateBase64Image } from '@/lib/validation/image-validation';
import {
  CompareImagesRequestSchema,
  DirectImageComparisonResultSchema,
  MAX_API_BASE64_CHARS,
} from '@/lib/validation/schemas';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const clientKey = `compare:${getClientIdentifier(request)}`;
  const rate = checkRateLimit(clientKey, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'RATE_LIMITED',
          message: `Too many image comparison requests. Please retry after ${rate.retryAfterSeconds} seconds.`,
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
    const rawText = await request.text();
    if (rawText.length > MAX_API_BASE64_CHARS * 2 + 8192) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: 'PAYLOAD_TOO_LARGE',
            message: 'Combined image comparison payload exceeds maximum allowed size.',
          },
        },
        { status: 413 }
      );
    }
    body = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'INVALID_JSON',
          message: 'Request body must be valid JSON.',
        },
      },
      { status: 400 }
    );
  }

  const parsed = CompareImagesRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'INVALID_REQUEST',
          message: 'Invalid image comparison request payload.',
        },
      },
      { status: 400 }
    );
  }

  const lostDecoded = decodeAndValidateBase64Image(
    parsed.data.lostImageBase64,
    parsed.data.lostMimeType,
    1.5 * 1024 * 1024
  );
  if (!lostDecoded.valid) {
    return NextResponse.json(
      {
        ok: false,
        error: { code: 'INVALID_LOST_IMAGE', message: lostDecoded.error },
      },
      { status: 400 }
    );
  }

  const foundDecoded = decodeAndValidateBase64Image(
    parsed.data.foundImageBase64,
    parsed.data.foundMimeType,
    1.5 * 1024 * 1024
  );
  if (!foundDecoded.valid) {
    return NextResponse.json(
      {
        ok: false,
        error: { code: 'INVALID_FOUND_IMAGE', message: foundDecoded.error },
      },
      { status: 400 }
    );
  }

  try {
    const promptText = [
      'Compare Image A (Lost Item) and Image B (Found Item).',
      wrapUntrustedInput('lost_item_summary', parsed.data.lostSummary),
      wrapUntrustedInput('found_item_summary', parsed.data.foundSummary),
      'Provide visual_compatibility (0 to 1), same_item_type, similarities, differences, distinctive_feature_matches, critical_contradictions, uncertainties, and an evidence-based explanation.',
    ].join('\n\n');

    const result = await generateStructuredGeminiJson({
      systemInstruction: COMPARE_IMAGES_SYSTEM_INSTRUCTION,
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: {
                mimeType: lostDecoded.detectedMime,
                data: Buffer.from(lostDecoded.bytes).toString('base64'),
              },
            },
            {
              inlineData: {
                mimeType: foundDecoded.detectedMime,
                data: Buffer.from(foundDecoded.bytes).toString('base64'),
              },
            },
            { text: promptText },
          ],
        },
      ],
      responseSchema: COMPARE_IMAGES_RESPONSE_SCHEMA,
      validator: DirectImageComparisonResultSchema,
      timeoutMs: 25_000,
    });

    return NextResponse.json(
      {
        ok: true,
        data: {
          comparison: result.data,
          model: result.model,
          durationMs: result.durationMs,
        },
      },
      { status: 200 }
    );
  } catch (err) {
    if (err instanceof GeminiServiceError) {
      return NextResponse.json(
        {
          ok: false,
          error: { code: err.code, message: err.message },
        },
        { status: err.statusCode }
      );
    }
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Unable to compare images right now.',
        },
      },
      { status: 500 }
    );
  }
}
