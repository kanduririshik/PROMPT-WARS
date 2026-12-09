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

export function getClientIdentifier(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip');
  if (realIp) return realIp.trim();
  return 'local-client';
}
