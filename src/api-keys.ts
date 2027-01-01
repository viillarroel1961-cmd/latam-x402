import crypto from "node:crypto";

export interface PrepaidKeyRecord {
  key: string;
  label: string;
  tier: string;
  expires_at: string | null;
}

export interface ApiKeyValidationResult {
  valid: boolean;
  reason?: "missing" | "not_configured" | "invalid" | "expired";
  label?: string;
  tier?: string;
  expires_at?: string | null;
}

function sha256(val: string): Buffer {
  return crypto.createHash("sha256").update(val, "utf8").digest();
}

function safeKeyEquals(a: string, b: string): boolean {
  return crypto.timingSafeEqual(sha256(a), sha256(b));
}

function parsePrepaidKeys(raw: string | undefined): PrepaidKeyRecord[] {
  const trimmed = (raw || "").trim();
  if (!trimmed) return [];

  // Format 1: JSON array or object
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsed)) {
        return parsed
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
          .map((item) => ({
            key: String(item.key || "").trim(),
            label: String(item.label || "prepaid_client").trim(),
            tier: String(item.tier || "prepaid").trim(),
            expires_at: item.expires_at ? String(item.expires_at).trim() : null,
          }))
          .filter((r) => r.key.length > 0);
      }
      if (parsed && typeof parsed === "object") {
        return Object.entries(parsed as Record<string, unknown>)
          .map(([key, val]) => {
            if (val && typeof val === "object") {
              const obj = val as Record<string, unknown>;
              return {
                key: key.trim(),
                label: String(obj.label || "prepaid_client").trim(),
                tier: String(obj.tier || "prepaid").trim(),
                expires_at: obj.expires_at ? String(obj.expires_at).trim() : null,
              };
            }
            return {
              key: key.trim(),
              label: String(val || "prepaid_client").trim(),
              tier: "prepaid",
              expires_at: null,
            };
          })
          .filter((r) => r.key.length > 0);
      }
    } catch {
      // Fallback to CSV parser below if JSON fails
    }
  }

  // Format 2: Comma-separated "key[:label[:tier[:YYYY-MM-DD]]]"
  return trimmed
    .split(/[,\n]+/)
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const parts = entry.split(":").map((p) => p.trim());
      const key = parts[0] || "";
      const label = parts[1] || "prepaid_client";
      const tier = parts[2] || "prepaid";
      const expires_at = parts[3] || null;
      return { key, label, tier, expires_at };
    })
    .filter((r) => r.key.length > 0);
}

export function extractApiKey(getHeader: (name: string) => string | undefined): string | null {
  const xKey = (getHeader("x-api-key") || "").trim();
  if (xKey) return xKey;
  const auth = (getHeader("authorization") || "").trim();
  if (auth.toLowerCase().startsWith("bearer ")) {
    const token = auth.slice(7).trim();
    if (token) return token;
  }
  return null;
}

export function isPrepaidApiKeyConfigured(): boolean {
  return parsePrepaidKeys(process.env.PREPAID_API_KEYS).length > 0;
}

export function validatePrepaidApiKey(
  rawKey: string | null | undefined,
  now: Date = new Date()
): ApiKeyValidationResult {
  const key = (rawKey || "").trim();
  if (!key) {
    return { valid: false, reason: "missing" };
  }
  const records = parsePrepaidKeys(process.env.PREPAID_API_KEYS);
  if (records.length === 0) {
    return { valid: false, reason: "not_configured" };
  }

  let matched: PrepaidKeyRecord | null = null;
  for (const rec of records) {
    if (safeKeyEquals(key, rec.key)) {
      matched = rec;
    }
  }

  if (!matched) {
    return { valid: false, reason: "invalid" };
  }

  if (matched.expires_at) {
    const expMs = Date.parse(
      matched.expires_at.length === 10 ? `${matched.expires_at}T23:59:59.999Z` : matched.expires_at
    );
    if (Number.isFinite(expMs) && now.getTime() > expMs) {
      return {
        valid: false,
        reason: "expired",
        label: matched.label,
        tier: matched.tier,
        expires_at: matched.expires_at,
      };
    }
  }

  return {
    valid: true,
    label: matched.label,
    tier: matched.tier,
    expires_at: matched.expires_at,
  };
}
