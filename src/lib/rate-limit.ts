import crypto from "crypto";
import { getEnv } from "@/lib/env";

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

let dailySaltState: { dayKey: string; salt: Buffer } | null = null;

function getDailySalt(now: number = Date.now()): Buffer {
  const dayKey = new Date(now).toISOString().slice(0, 10);
  if (!dailySaltState || dailySaltState.dayKey !== dayKey) {
    dailySaltState = {
      dayKey,
      salt: crypto.randomBytes(32),
    };
  }
  return dailySaltState.salt;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  const existing = buckets.get(key);

  if (!existing || now >= existing.resetAt) {
    const resetAt = now + windowMs;
    buckets.set(key, { count: 1, resetAt });
    // Occasional cleanup to prevent unbounded memory growth
    if (buckets.size > 5000) {
      for (const [k, v] of buckets.entries()) {
        if (now >= v.resetAt) buckets.delete(k);
      }
    }
    return { allowed: true, remaining: Math.max(0, limit - 1), resetAt };
  }

  if (existing.count >= limit) {
    return { allowed: false, remaining: 0, resetAt: existing.resetAt };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - existing.count),
    resetAt: existing.resetAt,
  };
}

/**
 * Extracts client IP respecting TRUST_PROXY only when explicitly enabled.
 */
export function getClientIp(request: Request): string {
  let trustProxy = false;
  try {
    trustProxy = getEnv().TRUST_PROXY;
  } catch {
    trustProxy = false;
  }

  if (trustProxy) {
    const forwarded = request.headers.get("x-forwarded-for");
    if (forwarded) {
      return forwarded.split(",")[0]?.trim() || "unknown";
    }
    const realIp = request.headers.get("x-real-ip");
    if (realIp?.trim()) return realIp.trim();
  }

  return "127.0.0.1";
}

/**
 * Computes an ephemeral daily HMAC(IP, daily_salt) in memory so raw IPs
 * are never stored in memory buckets, database tables, or logs.
 */
export function getHashedClientKey(request: Request, now: number = Date.now()): string {
  const rawIp = getClientIp(request);
  const salt = getDailySalt(now);
  return crypto.createHmac("sha256", salt).update(rawIp).digest("hex").slice(0, 32);
}
