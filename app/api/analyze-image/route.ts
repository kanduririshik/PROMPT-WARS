import { NextResponse } from 'next/server';
import {
  handleGeminiRouteError,
  jsonError,
  methodNotAllowedResponse,
  validateSecuredJsonPost,
} from '@/lib/ai/api-security';
import { generateStructuredGeminiJson } from '@/lib/ai/gemini-client';
import {
  VISION_RESPONSE_SCHEMA,
  VISION_SYSTEM_INSTRUCTION,
} from '@/lib/ai/prompts';
import { decodeAndValidateBase64Image } from '@/lib/validation/image-validation';
import {
  AnalyzeImageRequestSchema,
  GeminiVisionResultSchema,
  MAX_API_BASE64_CHARS,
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
    ratePrefix: 'analyze',
    maxRequestsPerMinute: 25,
    maxBodyChars: MAX_API_BASE64_CHARS + 4096,
    schema: AnalyzeImageRequestSchema,
    invalidMessage: 'Invalid image analysis payload or unsupported MIME type.',
  });
  if (!validated.ok) return validated.response;

  const decoded = decodeAndValidateBase64Image(
    validated.data.imageBase64,
    validated.data.mimeType,
    2 * 1024 * 1024
  );

  if (!decoded.valid) {
    return jsonError('INVALID_IMAGE', decoded.error, 400);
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
    return handleGeminiRouteError(err, 'Unable to analyze image right now.');
  }
}
