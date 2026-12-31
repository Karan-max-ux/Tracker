import "server-only";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { NextResponse } from "next/server";

const WINDOW_MS = 60_000;
const MAX_IN_MEMORY_BUCKETS = 10_000;

export interface RateLimitOptions {
  namespace: string;
  identifier: string;
  limit: number;
  windowMs?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  unavailable?: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
  backend: "upstash" | "memory" | "unavailable";
}

const memoryBuckets = new Map<string, number[]>();
const upstashLimiters = new Map<string, Ratelimit>();
let cachedRedisClient: Redis | null = null;
let cachedRedisConfigKey = "";
let warnedInMemoryFallback = false;

function getUpstashConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  return { url, token };
}

function getUpstashLimiter(
  url: string,
  token: string,
  namespace: string,
  limit: number,
  windowMs: number,
): Ratelimit {
  const configKey = `${url}|${token}`;
  if (!cachedRedisClient || cachedRedisConfigKey !== configKey) {
    cachedRedisClient = new Redis({ url, token });
    cachedRedisConfigKey = configKey;
    upstashLimiters.clear();
  }

  const limiterKey = `${namespace}:${limit}:${windowMs}`;
  const existing = upstashLimiters.get(limiterKey);
  if (existing) return existing;

  const windowSeconds = Math.max(1, Math.ceil(windowMs / 1000));
  const created = new Ratelimit({
    redis: cachedRedisClient,
    limiter: Ratelimit.slidingWindow(limit, `${windowSeconds} s`),
    prefix: `coursetrack:rl:${namespace}`,
  });
  upstashLimiters.set(limiterKey, created);
  return created;
}

function pruneMemoryBuckets(now: number, windowMs: number): void {
  const cutoff = now - windowMs;
  for (const [key, timestamps] of memoryBuckets) {
    const active = timestamps.filter((t) => t > cutoff);
    if (active.length === 0) {
      memoryBuckets.delete(key);
    } else if (active.length !== timestamps.length) {
      memoryBuckets.set(key, active);
    }
  }

  // Hard cap to prevent unbounded memory growth even under high cardinality
  while (memoryBuckets.size >= MAX_IN_MEMORY_BUCKETS) {
    const oldestKey = memoryBuckets.keys().next().value;
    if (oldestKey === undefined) break;
    memoryBuckets.delete(oldestKey);
  }
}

function checkInMemoryRateLimit({
  namespace,
  identifier,
  limit,
  windowMs = WINDOW_MS,
}: RateLimitOptions): RateLimitResult {
  if (!warnedInMemoryFallback && process.env.NODE_ENV !== "test") {
    warnedInMemoryFallback = true;
    console.warn(
      "[CourseTrack] Upstash Redis is not configured; using bounded in-memory rate limiting (single-instance dev only).",
    );
  }

  const now = Date.now();
  if (memoryBuckets.size >= MAX_IN_MEMORY_BUCKETS) {
    pruneMemoryBuckets(now, windowMs);
  }

  const key = `${namespace}:${identifier}`;
  const windowStart = now - windowMs;
  const existing = (memoryBuckets.get(key) ?? []).filter(
    (timestamp) => timestamp > windowStart,
  );

  if (existing.length >= limit) {
    memoryBuckets.set(key, existing);
    const oldest = existing[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + windowMs - now) / 1000),
    );
    return {
      allowed: false,
      limit,
      remaining: 0,
      retryAfterSeconds,
      backend: "memory",
    };
  }

  existing.push(now);
  memoryBuckets.set(key, existing);
  return {
    allowed: true,
    limit,
    remaining: Math.max(0, limit - existing.length),
    retryAfterSeconds: 0,
    backend: "memory",
  };
}

export async function checkRateLimit(
  options: RateLimitOptions,
): Promise<RateLimitResult> {
  const windowMs = options.windowMs ?? WINDOW_MS;
  const upstashConfig = getUpstashConfig();

  if (upstashConfig) {
    try {
      const limiter = getUpstashLimiter(
        upstashConfig.url,
        upstashConfig.token,
        options.namespace,
        options.limit,
        windowMs,
      );
      const outcome = await limiter.limit(options.identifier);
      const retryAfterSeconds = outcome.success
        ? 0
        : Math.max(1, Math.ceil((outcome.reset - Date.now()) / 1000));
      return {
        allowed: outcome.success,
        limit: outcome.limit,
        remaining: Math.max(0, outcome.remaining),
        retryAfterSeconds,
        backend: "upstash",
      };
    } catch {
      return {
        allowed: false,
        unavailable: true,
        limit: options.limit,
        remaining: 0,
        retryAfterSeconds: 30,
        backend: "unavailable",
      };
    }
  }

  if (process.env.NODE_ENV === "production") {
    return {
      allowed: false,
      unavailable: true,
      limit: options.limit,
      remaining: 0,
      retryAfterSeconds: 60,
      backend: "unavailable",
    };
  }

  return checkInMemoryRateLimit({ ...options, windowMs });
}

export function createRateLimitErrorResponse(
  result: RateLimitResult,
): NextResponse {
  if (result.unavailable) {
    return NextResponse.json(
      {
        ok: false,
        code: "RATE_LIMITER_UNAVAILABLE",
        error:
          "Shared rate limiting is not configured or temporarily unavailable on this server.",
        retryable: true,
      },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  }

  return NextResponse.json(
    {
      ok: false,
      code: "RATE_LIMITED",
      error: `Too many requests. Please wait ${result.retryAfterSeconds}s and try again.`,
      retryable: true,
    },
    {
      status: 429,
      headers: {
        "Cache-Control": "no-store",
        "Retry-After": String(result.retryAfterSeconds),
        "X-RateLimit-Limit": String(result.limit),
        "X-RateLimit-Remaining": String(result.remaining),
      },
    },
  );
}

export function parsePositiveRateLimit(
  rawValue: string | undefined,
  fallback: number,
): number {
  const parsed = Number(rawValue);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

export function resetInMemoryRateLimitsForTests(): void {
  memoryBuckets.clear();
  upstashLimiters.clear();
  cachedRedisClient = null;
  cachedRedisConfigKey = "";
  warnedInMemoryFallback = false;
}
