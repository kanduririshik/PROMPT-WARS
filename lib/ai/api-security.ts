import { NextResponse } from 'next/server';
import type { ZodType } from 'zod';
import { checkRateLimit, getClientIdentifier } from './rate-limit';

export interface ApiErrorShape {
  ok: false;
  error: {
    code: string;
    message: string;
  };
}

export function jsonError(
  code: string,
  message: string,
  status: number,
  extraHeaders?: Record<string, string>
): NextResponse<ApiErrorShape> {
  return NextResponse.json(
    { ok: false, error: { code, message } },
    { status, headers: extraHeaders }
  );
}

/**
 * Verifies same-origin for browser POST requests when an Origin header is supplied.
 * Requests without Origin (e.g. same-host server/unit test callers) are permitted, while
 * mismatched cross-origin requests are rejected to reduce CSRF / third-party quota abuse.
 */
export function isAllowedSameOriginRequest(request: Request): boolean {
  const originHeader = request.headers.get('origin');
  if (!originHeader) {
    const fetchSite = request.headers.get('sec-fetch-site');
    if (fetchSite && fetchSite === 'cross-site') {
      return false;
    }
    return true;
  }

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(originHeader);
  } catch {
    return false;
  }

  const hostHeader =
    request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  if (hostHeader) {
    const cleanHost = hostHeader.split(',')[0]?.trim().toLowerCase();
    return parsedOrigin.host.toLowerCase() === cleanHost;
  }

  try {
    const reqUrl = new URL(request.url);
    return parsedOrigin.origin === reqUrl.origin;
  } catch {
    return false;
  }
}

export function methodNotAllowedResponse(): NextResponse<ApiErrorShape> {
  return jsonError('METHOD_NOT_ALLOWED', 'Only POST requests are supported on this endpoint.', 405, {
    Allow: 'POST',
  });
}

export function handleGeminiRouteError(
  err: unknown,
  fallbackMessage: string
): NextResponse<ApiErrorShape> {
  if (
    err instanceof Error &&
    'code' in err &&
    'statusCode' in err &&
    typeof (err as { code: unknown }).code === 'string' &&
    typeof (err as { statusCode: unknown }).statusCode === 'number'
  ) {
    const gErr = err as Error & { code: string; statusCode: number };
    return jsonError(gErr.code, gErr.message, gErr.statusCode);
  }
  return jsonError('INTERNAL_ERROR', fallbackMessage, 500);
}

/**
 * Validates Origin, rate limit, Content-Type, raw body byte size, JSON syntax, and strict Zod schema
 * before touching any AI route logic or Gemini credentials.
 */
export async function validateSecuredJsonPost<T>(params: {
  request: Request;
  ratePrefix: string;
  maxRequestsPerMinute: number;
  maxBodyChars: number;
  schema: ZodType<T>;
  invalidMessage: string;
}): Promise<
  | { ok: true; data: T }
  | { ok: false; response: NextResponse<ApiErrorShape> }
> {
  const { request, ratePrefix, maxRequestsPerMinute, maxBodyChars, schema, invalidMessage } = params;

  if (!isAllowedSameOriginRequest(request)) {
    return {
      ok: false,
      response: jsonError(
        'FORBIDDEN_ORIGIN',
        'Cross-origin API requests are not permitted.',
        403
      ),
    };
  }

  const clientKey = `${ratePrefix}:${getClientIdentifier(request)}`;
  const rate = checkRateLimit(clientKey, maxRequestsPerMinute, 60_000);
  if (!rate.allowed) {
    return {
      ok: false,
      response: jsonError(
        'RATE_LIMITED',
        `Too many requests. Please retry after ${rate.retryAfterSeconds} seconds.`,
        429,
        { 'Retry-After': String(rate.retryAfterSeconds) }
      ),
    };
  }

  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return {
      ok: false,
      response: jsonError(
        'UNSUPPORTED_MEDIA_TYPE',
        'Requests must use Content-Type: application/json.',
        415
      ),
    };
  }

  let body: unknown;
  try {
    const rawText = await request.text();
    if (rawText.length > maxBodyChars) {
      return {
        ok: false,
        response: jsonError(
          'PAYLOAD_TOO_LARGE',
          'Request payload exceeds maximum allowed size.',
          413
        ),
      };
    }
    body = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      response: jsonError('INVALID_JSON', 'Request body must be valid JSON.', 400),
    };
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      response: jsonError('INVALID_REQUEST', invalidMessage, 400),
    };
  }

  return { ok: true, data: parsed.data };
}
