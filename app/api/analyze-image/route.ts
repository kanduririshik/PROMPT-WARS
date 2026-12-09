import { NextResponse } from 'next/server';
import {
  GeminiServiceError,
  generateStructuredGeminiJson,
} from '@/lib/ai/gemini-client';
import {
  VISION_RESPONSE_SCHEMA,
  VISION_SYSTEM_INSTRUCTION,
} from '@/lib/ai/prompts';
import { checkRateLimit, getClientIdentifier } from '@/lib/ai/rate-limit';
import { decodeAndValidateBase64Image } from '@/lib/validation/image-validation';
import {
  AnalyzeImageRequestSchema,
  GeminiVisionResultSchema,
  MAX_API_BASE64_CHARS,
} from '@/lib/validation/schemas';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const clientKey = `analyze:${getClientIdentifier(request)}`;
  const rate = checkRateLimit(clientKey, 25, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'RATE_LIMITED',
          message: `Too many image analysis requests. Please retry after ${rate.retryAfterSeconds} seconds.`,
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
    if (rawText.length > MAX_API_BASE64_CHARS + 4096) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: 'PAYLOAD_TOO_LARGE',
            message: 'Request payload exceeds maximum allowed size.',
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

  const parsed = AnalyzeImageRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'INVALID_REQUEST',
          message: 'Invalid image analysis payload or unsupported MIME type.',
        },
      },
      { status: 400 }
    );
  }

  const decoded = decodeAndValidateBase64Image(
    parsed.data.imageBase64,
    parsed.data.mimeType,
    2 * 1024 * 1024 // 2 MB server binary ceiling for compressed uploaded image
  );

  if (!decoded.valid) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'INVALID_IMAGE',
          message: decoded.error,
        },
      },
      { status: 400 }
    );
  }

  try {
    const cleanBase64 = Buffer.from(decoded.bytes).toString('base64');
    const result = await generateStructuredGeminiJson({
      systemInstruction: VISION_SYSTEM_INSTRUCTION,
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: {
                mimeType: decoded.detectedMime,
                data: cleanBase64,
              },
            },
            {
              text: 'Examine this uploaded photograph and extract only observable item characteristics into the required JSON schema.',
            },
          ],
        },
      ],
      responseSchema: VISION_RESPONSE_SCHEMA,
      validator: GeminiVisionResultSchema,
      timeoutMs: 25_000,
    });

    return NextResponse.json(
      {
        ok: true,
        data: {
          analysis: result.data,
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
          error: {
            code: err.code,
            message: err.message,
          },
        },
        { status: err.statusCode }
      );
    }

    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Unable to analyze image right now.',
        },
      },
      { status: 500 }
    );
  }
}
