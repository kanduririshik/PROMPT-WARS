interface RateLimitEntry {
  timestamps: number[];
}

const rateLimitStore = new Map<string, RateLimitEntry>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Lightweight per-instance sliding-window rate limiter for API routes.
 * Note: In serverless deployments like Vercel, each warm instance maintains its own window;
 * platform-level WAF/rate limiting provides distributed enforcement.
 */
export function checkRateLimit(
  clientKey: string,
  maxRequests: number = 30,
  windowMs: number = 60_000,
  nowMs: number = Date.now()
): RateLimitResult {
  const cutoff = nowMs - windowMs;
  const existing = rateLimitStore.get(clientKey);
  const recent = existing ? existing.timestamps.filter((t) => t > cutoff) : [];

  if (recent.length >= maxRequests) {
    const oldestInWindow = recent[0] ?? nowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldestInWindow + windowMs - nowMs) / 1000));
    rateLimitStore.set(clientKey, { timestamps: recent });
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  recent.push(nowMs);
  rateLimitStore.set(clientKey, { timestamps: recent });

  // Prevent unbounded memory growth
  if (rateLimitStore.size > 1000) {
    for (const [key, entry] of rateLimitStore.entries()) {
      if (entry.timestamps.every((t) => t <= cutoff)) {
        rateLimitStore.delete(key);
      }
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - recent.length),
    retryAfterSeconds: 0,
  };
}

/**
 * Derives a bounded rate-limiting bucket key without blindly trusting client-spoofed headers.
 * Prefers platform-populated single-IP headers (x-vercel-forwarded-for, cf-connecting-ip, x-real-ip)
 * before falling back to host/user-agent locality when running locally or on self-hosted Node.
 */
export function getClientIdentifier(request: Request): string {
  const vercelIp = request.headers.get('x-vercel-forwarded-for');
  if (vercelIp) {
    const clean = vercelIp.split(',')[0]?.trim().slice(0, 64);
    if (clean) return clean;
  }

  const cfIp = request.headers.get('cf-connecting-ip');
  if (cfIp) {
    const clean = cfIp.trim().slice(0, 64);
    if (clean) return clean;
  }

  const realIp = request.headers.get('x-real-ip');
  if (realIp) {
    const clean = realIp.trim().slice(0, 64);
    if (clean) return clean;
  }

  const host = (request.headers.get('host') ?? 'local').slice(0, 64);
  const ua = (request.headers.get('user-agent') ?? 'unknown').slice(0, 48);
  return `local:${host}:${ua}`;
}
