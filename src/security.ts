import crypto from "node:crypto";
import type { Context } from "hono";

export function generateCspNonce(): string {
  return crypto.randomBytes(16).toString("base64");
}

export function buildHtmlCsp(nonce: string): string {
  return [
    "default-src 'none'",
    `script-src 'nonce-${nonce}'`,
    `style-src 'nonce-${nonce}'`,
    "img-src 'self' data:",
    "connect-src 'self'",
    "font-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "upgrade-insecure-requests",
  ].join("; ");
}

export function applySecurityHeaders(
  c: Context,
  opts: { isHtml?: boolean; nonce?: string } = {}
): void {
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
  c.header("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  c.header("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  c.header("X-Permitted-Cross-Domain-Policies", "none");

  if (opts.isHtml && opts.nonce) {
    c.header("Cross-Origin-Opener-Policy", "same-origin");
    c.header("Cross-Origin-Resource-Policy", "same-origin");
    c.header("Content-Security-Policy", buildHtmlCsp(opts.nonce));
  } else {
    c.header("Cross-Origin-Resource-Policy", "cross-origin");
    c.header("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
  }
}

export function getClientIp(getHeader: (name: string) => string | undefined): string {
  const xff = (getHeader("x-forwarded-for") || "").split(",")[0]?.trim();
  if (xff) return xff.slice(0, 64);
  const realIp = (getHeader("x-real-ip") || "").trim();
  if (realIp) return realIp.slice(0, 64);
  return "unknown";
}

// Lightweight in-memory sliding-window limiter for failed API-key attempts (anti brute-force)
const FAILED_AUTH_WINDOW_MS = 60_000;
const FAILED_AUTH_MAX_ATTEMPTS = 20;
const failedAuthStore = new Map<string, { count: number; resetAt: number }>();

function pruneFailedAuthStore(nowMs: number): void {
  if (failedAuthStore.size < 256) return;
  for (const [k, v] of failedAuthStore.entries()) {
    if (nowMs >= v.resetAt) failedAuthStore.delete(k);
  }
}

export function checkFailedAuthRateLimit(ip: string, nowMs: number = Date.now()): {
  blocked: boolean;
  retryAfterSec: number;
} {
  const entry = failedAuthStore.get(ip);
  if (!entry || nowMs >= entry.resetAt) {
    return { blocked: false, retryAfterSec: 0 };
  }
  if (entry.count >= FAILED_AUTH_MAX_ATTEMPTS) {
    return {
      blocked: true,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - nowMs) / 1000)),
    };
  }
  return { blocked: false, retryAfterSec: 0 };
}

export function recordFailedAuthAttempt(ip: string, nowMs: number = Date.now()): {
  blocked: boolean;
  retryAfterSec: number;
} {
  pruneFailedAuthStore(nowMs);
  const entry = failedAuthStore.get(ip);
  if (!entry || nowMs >= entry.resetAt) {
    failedAuthStore.set(ip, { count: 1, resetAt: nowMs + FAILED_AUTH_WINDOW_MS });
    return { blocked: false, retryAfterSec: 0 };
  }
  entry.count += 1;
  if (entry.count >= FAILED_AUTH_MAX_ATTEMPTS) {
    return {
      blocked: true,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - nowMs) / 1000)),
    };
  }
  return { blocked: false, retryAfterSec: 0 };
}

export function resetFailedAuthRateLimitForTests(): void {
  failedAuthStore.clear();
}
