import type { MiddlewareHandler } from "hono";
import type { X402RuntimeConfig } from "./openapi.js";

export interface SaleEvent {
  timestamp_utc: string;
  timestamp_vet: string;
  endpoint: string;
  query: string;
  price_usd: string;
  amount_usdc: number;
  network: string;
  tx_hash: string;
  buyer: string;
  status: number;
  latency_ms: number;
  country: string;
  user_agent: string;
}

export type InteractionEventType =
  | "x402_challenge"
  | "x402_payment_failed"
  | "mcp_call"
  | "mcp_list"
  | "demo_call";

export interface InteractionEvent {
  timestamp_utc: string;
  timestamp_vet: string;
  event_type: InteractionEventType;
  endpoint: string;
  query: string;
  tool_name: string;
  status: number;
  had_payment_header: boolean;
  price_usd: string;
  latency_ms: number;
  country: string;
  user_agent: string;
  detail: string;
}

const INTERNAL_MCP_UA_MARKER = "latam-x402-internal-mcp";

const PROBE_UA_PATTERNS = [
  // v1.5.0 base
  "lumiere-paycheck-prober",
  "botsrated-probe",
  "x402-observer",
  "x402-discovery-probe",
  "x402-measurement-research",
  "x402-doctor-trust-scan",
  "mareliberum",
  "blockchainiq-etl",
  "unpaid check",
  "never pays",
  "makes no payments",
  "no payment is ever sent",
  "latam-x402-verify",
  "latam-x402-v1",
  INTERNAL_MCP_UA_MARKER,
  // v1.5.1: indexers, directories, observatories & health bots seen in Interacciones
  "p0-catalog",
  "x402-bazaar-rank",
  "unpaid 402",
  "unpaid quote",
  "agent-tools.cloud",
  "brickbluebot",
  "agentprobe",
  "agents-trust-probe",
  "x402-router-crawler",
  "logicnodes-observatory",
  "payapi-healthcheck",
  "sealkeeperbot",
  "boternitybot",
  "x402-healthbot",
  "x402-watch",
  "x402-conformance-check",
  "verantis-verifier",
  "agentvalcon-collector",
  "no payment is made",
  "whatagentsbuy-probe",
  "agenstrybot",
  "x402 census",
  "serankingbacklinksbot",
  "x402-directory-check",
  "daisy-global-value-scout",
  "x402-mpp-liveness",
  "liveness probe",
  "no payment sent",
  "lumitrustprobe",
  "agenteconomyreport",
  "x402-collector",
  "analoghubris-trustindex",
  "no payment attached",
  "agensus-probe",
  "x402-seller-probe",
  "payai-bazaar",
  "agent402-index",
  "keptvowbot",
  "402explorer",
  "tanod-referee",
  "allow402-quote",
  "fourohtwo-directory",
  "agentalog-sonda",
  "meta-externalagent",
  "subpay.ai-payability-check",
  "payability-check",
  "x402lens-indexer",
  "commonsquare-catalog",
  "wagebazaarprobe",
  "x402watch",
  "aipaygenbot",
  "preflight/",
  "passive checks",
  "one unpaid request",
  // Generic unpaid scanner/healthcheck signatures
  "crawler",
  "healthcheck",
  "health-check",
  "health check",
  "healthbot",
  "liveness",
  "trust-probe",
  "trust-scan",
  "trustindex",
  "read-only",
  "backlinks",
  "directory-check",
  "conformance-check",
];

const CRON_NODE_MINUTES = new Set([6, 7, 35, 36, 37]);

export function isInternalMcpRequest(userAgent: string): boolean {
  return (userAgent || "").toLowerCase().includes(INTERNAL_MCP_UA_MARKER);
}

export function isKnownUnpaidProbe(
  userAgent: string,
  opts?: { country?: string; timestampUtc?: string }
): boolean {
  const ua = (userAgent || "").trim().toLowerCase();
  if (!ua) return false;
  if (ua === "mozilla/5.0") return true;
  if (PROBE_UA_PATTERNS.some((p) => ua.includes(p))) return true;
  // Periodic external Node monitor hitting every 30m at :06/:07 and :35/:36/:37 from US
  if (ua === "node" && (opts?.country || "").toUpperCase() === "US") {
    const ts = opts?.timestampUtc ? new Date(opts.timestampUtc) : new Date();
    if (!Number.isNaN(ts.getTime()) && CRON_NODE_MINUTES.has(ts.getUTCMinutes())) {
      return true;
    }
  }
  return false;
}

const runtimeStats = {
  started_at_utc: new Date().toISOString(),
  sales_200: 0,
  api_key_calls: 0,
  challenges_402: 0,
  payment_failed: 0,
  mcp_calls: 0,
  mcp_lists: 0,
  demo_calls: 0,
  probes_ignored: 0,
  last_interaction_sheet_status: "none",
  by_endpoint: {} as Record<string, { sales: number; challenges_402: number; payment_failed: number }>,
};

function bumpEndpointStat(
  endpoint: string,
  field: "sales" | "challenges_402" | "payment_failed"
): void {
  if (!runtimeStats.by_endpoint[endpoint]) {
    runtimeStats.by_endpoint[endpoint] = { sales: 0, challenges_402: 0, payment_failed: 0 };
  }
  runtimeStats.by_endpoint[endpoint][field] += 1;
}

export function getRuntimeStats() {
  return {
    ...runtimeStats,
    by_endpoint: { ...runtimeStats.by_endpoint },
  };
}

interface DecodedSettleResponse {
  success?: boolean;
  transaction?: string;
  network?: string;
  payer?: string;
  amount?: string;
}

interface DecodedPaymentPayload {
  payload?: {
    authorization?: {
      from?: string;
      value?: string;
    };
  };
}

function decodeBase64Json<T>(raw: string | undefined | null): T | null {
  if (!raw) return null;
  try {
    const normalized = raw.trim().replace(/-/g, "+").replace(/_/g, "/");
    const json = Buffer.from(normalized, "base64").toString("utf8");
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

function resolveRoutePrice(path: string, cfg: X402RuntimeConfig): string {
  if (path === "/api/v1/bcv") return cfg.prices.bcv;
  if (path === "/api/v1/latam-fx") return cfg.prices.latamFx;
  if (path === "/api/v1/latam-fx/anomalies") return cfg.prices.latamFxAnomalies;
  if (path === "/api/v1/bvc" || path.startsWith("/api/v1/bvc/")) return cfg.prices.bvc;
  if (path === "/api/v1/crypto") return cfg.prices.crypto;
  if (path === "/api/v1/crypto/signals") return cfg.prices.cryptoSignals;
  if (path === "/api/v1/liquidity") return cfg.prices.liquidity;
  if (path === "/api/v1/predictions") return cfg.prices.predictions;
  if (path === "/api/v1/ecosystem") return cfg.prices.ecosystem;
  return "$0";
}

function parseUsdPrice(priceStr: string): number {
  const n = Number(priceStr.replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

function formatVetTimestamp(date: Date): string {
  const vet = new Date(date.getTime() - 4 * 60 * 60 * 1000);
  return vet.toISOString().replace("T", " ").slice(0, 19);
}

function cleanEnvToken(val: string | undefined): string {
  return (val || "").replace(/\s+/g, "");
}

export function isSalesHookConfigured(): {
  google_sheets: boolean;
  webhook: boolean;
} {
  const google_sheets = Boolean(
    cleanEnvToken(process.env.SALES_SHEET_WEBHOOK_URL) &&
      cleanEnvToken(process.env.SALES_SHEET_KEY) &&
      cleanEnvToken(process.env.SALES_SHEET_ID)
  );
  const webhook = Boolean(cleanEnvToken(process.env.SALES_WEBHOOK_URL));
  return { google_sheets, webhook };
}

export function isInteractionsHookConfigured(): {
  google_sheets: boolean;
  webhook: boolean;
} {
  const hasBridge = Boolean(
    cleanEnvToken(process.env.SALES_SHEET_WEBHOOK_URL) &&
      cleanEnvToken(process.env.SALES_SHEET_KEY)
  );
  const hasDedicatedSheet = Boolean(cleanEnvToken(process.env.INTERACTIONS_SHEET_ID));
  const hasTabOnSalesSheet = Boolean(
    cleanEnvToken(process.env.SALES_SHEET_ID) && process.env.INTERACTIONS_SHEET_NAME?.trim()
  );
  const google_sheets = hasBridge && (hasDedicatedSheet || hasTabOnSalesSheet);
  const webhook = Boolean(cleanEnvToken(process.env.INTERACTIONS_WEBHOOK_URL));
  return { google_sheets, webhook };
}

export async function dispatchInteractionEvent(ev: InteractionEvent): Promise<void> {
  // Never filter real payment attempts/failures; filter known unpaid uptime/index probes
  if (
    !ev.had_payment_header &&
    isKnownUnpaidProbe(ev.user_agent, {
      country: ev.country,
      timestampUtc: ev.timestamp_utc,
    })
  ) {
    runtimeStats.probes_ignored += 1;
    return;
  }

  // Structured log always available in Vercel runtime logs
  console.log(JSON.stringify({ event: "x402_interaction", ...ev }));

  const tasks: Promise<void>[] = [];

  const sheetUrl = cleanEnvToken(process.env.SALES_SHEET_WEBHOOK_URL);
  const sheetKey = cleanEnvToken(process.env.SALES_SHEET_KEY);
  const dedicatedId = cleanEnvToken(process.env.INTERACTIONS_SHEET_ID);
  const tabName = process.env.INTERACTIONS_SHEET_NAME?.trim();
  const targetSheetId = dedicatedId || (tabName ? cleanEnvToken(process.env.SALES_SHEET_ID) : "");
  const targetSheetName = dedicatedId ? tabName || undefined : tabName || undefined;

  if (sheetUrl && sheetKey && targetSheetId) {
    tasks.push(
      fetch(sheetUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        redirect: "follow",
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          action: "sheet-append",
          key: sheetKey,
          sheetId: targetSheetId,
          ...(targetSheetName ? { sheetName: targetSheetName } : {}),
          values: [
            [
              ev.timestamp_utc,
              ev.timestamp_vet,
              ev.event_type,
              ev.endpoint,
              ev.query,
              ev.tool_name,
              ev.status,
              ev.had_payment_header ? "true" : "false",
              ev.price_usd.startsWith("$") ? `'${ev.price_usd}` : ev.price_usd,
              ev.latency_ms,
              ev.country,
              ev.user_agent,
              ev.detail,
            ],
          ],
        }),
      })
        .then(async (res) => {
          const bodyText = await res.text().catch(() => "");
          if (!res.ok) {
            runtimeStats.last_interaction_sheet_status = `http_${res.status}`;
            console.error(`interaction-hook sheet HTTP ${res.status}: ${bodyText.slice(0, 160)}`);
          } else if (bodyText.includes('"error"')) {
            runtimeStats.last_interaction_sheet_status = `bridge_error:${bodyText.slice(0, 80)}`;
            console.error(`interaction-hook sheet bridge error: ${bodyText.slice(0, 160)}`);
          } else if (bodyText.includes('"ok":true') || bodyText.includes('"appendedRows"')) {
            runtimeStats.last_interaction_sheet_status = "ok";
          } else {
            runtimeStats.last_interaction_sheet_status = `unexpected_200:${bodyText.replace(/\s+/g, " ").slice(0, 80)}`;
          }
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          const safeMsg = msg.replace(/https?:\/\/\S+/gi, "[redacted-url]").slice(0, 80);
          runtimeStats.last_interaction_sheet_status = `fetch_error:${safeMsg}`;
          console.error("interaction-hook sheet error:", safeMsg);
        })
    );
  }

  const webhookUrl = cleanEnvToken(process.env.INTERACTIONS_WEBHOOK_URL);
  if (webhookUrl) {
    const isDiscord = webhookUrl.includes("discord.com/api/webhooks");
    const body = isDiscord
      ? {
          content: `**latam-x402 ${ev.event_type}** | \`${ev.endpoint}${ev.query}\`${ev.tool_name ? ` tool \`${ev.tool_name}\`` : ""} | HTTP ${ev.status} | payHdr=${ev.had_payment_header} | ${ev.country || "??"} | ${ev.detail}`,
        }
      : { event: "x402_interaction", ...ev };

    tasks.push(
      fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(3000),
        body: JSON.stringify(body),
      })
        .then((res) => {
          if (!res.ok) console.error(`interaction-hook webhook HTTP ${res.status}`);
        })
        .catch((err) => {
          console.error(
            "interaction-hook webhook error:",
            err instanceof Error ? err.message : String(err)
          );
        })
    );
  }

  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
}

export async function trackMcpRpcInteraction(opts: {
  method: string;
  toolName?: string;
  result?: Record<string, unknown> | null;
  hadPaymentHeader: boolean;
  latencyMs: number;
  country: string;
  userAgent: string;
}): Promise<void> {
  if (opts.method !== "tools/call" && opts.method !== "tools/list") {
    return;
  }
  const now = new Date();
  let detail = "ok";
  let status = 200;

  if (opts.method === "tools/list") {
    runtimeStats.mcp_lists += 1;
    detail = "tools_list";
  } else {
    runtimeStats.mcp_calls += 1;
    const resObj = (opts.result?.result || {}) as {
      isError?: boolean;
      content?: Array<{ text?: string }>;
    };
    const firstText = resObj?.content?.[0]?.text || "";
    if (resObj?.isError) {
      status = 500;
      detail = firstText.slice(0, 120) || "mcp_error";
    } else if (firstText.includes('"status": 402') || firstText.includes("HTTP 402")) {
      status = 402;
      detail = "mcp_402_no_wallet_or_payment";
    }
  }

  try {
    await dispatchInteractionEvent({
      timestamp_utc: now.toISOString(),
      timestamp_vet: formatVetTimestamp(now),
      event_type: opts.method === "tools/list" ? "mcp_list" : "mcp_call",
      endpoint: "/api/mcp",
      query: "",
      tool_name: opts.toolName || "",
      status,
      had_payment_header: opts.hadPaymentHeader,
      price_usd: "$0",
      latency_ms: opts.latencyMs,
      country: opts.country,
      user_agent: opts.userAgent.slice(0, 160),
      detail,
    });
  } catch (err) {
    console.error("mcp interaction track error:", err instanceof Error ? err.message : String(err));
  }
}

export async function trackDemoInteraction(opts: {
  endpoint: string;
  query: string;
  latencyMs: number;
  country: string;
  userAgent: string;
}): Promise<void> {
  if (isInternalMcpRequest(opts.userAgent)) {
    return;
  }
  runtimeStats.demo_calls += 1;
  const now = new Date();
  try {
    await dispatchInteractionEvent({
      timestamp_utc: now.toISOString(),
      timestamp_vet: formatVetTimestamp(now),
      event_type: "demo_call",
      endpoint: opts.endpoint,
      query: opts.query,
      tool_name: "",
      status: 200,
      had_payment_header: false,
      price_usd: "$0",
      latency_ms: opts.latencyMs,
      country: opts.country,
      user_agent: opts.userAgent.slice(0, 160),
      detail: "free_demo_sample",
    });
  } catch (err) {
    console.error("demo interaction track error:", err instanceof Error ? err.message : String(err));
  }
}

export async function dispatchSaleEvent(sale: SaleEvent): Promise<void> {
  // Structured log always available in Vercel runtime logs
  console.log(JSON.stringify({ event: "x402_sale", ...sale }));

  const tasks: Promise<void>[] = [];

  // Sink 1: Google Sheets via Apps Script bridge
  const sheetUrl = cleanEnvToken(process.env.SALES_SHEET_WEBHOOK_URL);
  const sheetKey = cleanEnvToken(process.env.SALES_SHEET_KEY);
  const sheetId = cleanEnvToken(process.env.SALES_SHEET_ID);
  const sheetName = process.env.SALES_SHEET_NAME?.trim();

  if (sheetUrl && sheetKey && sheetId) {
    tasks.push(
      fetch(sheetUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        redirect: "follow",
        signal: AbortSignal.timeout(8500),
        body: JSON.stringify({
          action: "sheet-append",
          key: sheetKey,
          sheetId,
          ...(sheetName ? { sheetName } : {}),
          values: [
            [
              sale.timestamp_utc,
              sale.timestamp_vet,
              sale.endpoint,
              sale.query,
              sale.price_usd.startsWith("$") ? `'${sale.price_usd}` : sale.price_usd,
              sale.amount_usdc,
              sale.network,
              sale.tx_hash,
              sale.buyer,
              sale.status,
              sale.latency_ms,
              sale.country,
              sale.user_agent,
            ],
          ],
        }),
      })
        .then(async (res) => {
          const bodyText = await res.text().catch(() => "");
          if (!res.ok) {
            console.error(`sales-hook sheet HTTP ${res.status}: ${bodyText.slice(0, 200)}`);
          } else if (bodyText.includes('"error"')) {
            console.error(`sales-hook sheet bridge error: ${bodyText.slice(0, 200)}`);
          }
        })
        .catch((err) => {
          console.error("sales-hook sheet error:", err instanceof Error ? err.message : String(err));
        })
    );
  }

  // Sink 2: Optional generic JSON or Discord webhook
  const webhookUrl = cleanEnvToken(process.env.SALES_WEBHOOK_URL);
  const webhookToken = cleanEnvToken(process.env.SALES_WEBHOOK_TOKEN);

  if (webhookUrl) {
    const isDiscord = webhookUrl.includes("discord.com/api/webhooks");
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (webhookToken && !isDiscord) {
      headers.Authorization = `Bearer ${webhookToken}`;
    }

    const body = isDiscord
      ? {
          content: `**latam-x402 venta** | \`${sale.endpoint}${sale.query}\` | **${sale.price_usd} USDC** | buyer \`${sale.buyer || "unknown"}\` | tx \`${sale.tx_hash || "n/a"}\``,
        }
      : { event: "x402_sale", ...sale };

    tasks.push(
      fetch(webhookUrl, {
        method: "POST",
        headers,
        signal: AbortSignal.timeout(4000),
        body: JSON.stringify(body),
      })
        .then((res) => {
          if (!res.ok) {
            console.error(`sales-hook webhook HTTP ${res.status}`);
          }
        })
        .catch((err) => {
          console.error("sales-hook webhook error:", err instanceof Error ? err.message : String(err));
        })
    );
  }

  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
}

/**
 * Middleware que debe registrarse ANTES de paymentMiddleware en `/api/v1/*`.
 * - Registra ventas liquidadas (HTTP 2xx + cabecera PAYMENT-RESPONSE).
 * - Registra interacciones sin pago (HTTP 402) e intentos de pago fallidos.
 */
export function createSalesTrackingMiddleware(cfg: X402RuntimeConfig): MiddlewareHandler {
  return async (c, next) => {
    const startedAt = Date.now();
    await next();

    const status = c.res.status;
    const now = new Date();
    const url = new URL(c.req.url);
    const endpoint = c.req.path;
    const priceUsd = resolveRoutePrice(endpoint, cfg);
    const paymentHeader =
      c.req.header("payment-signature") || c.req.header("x-payment");
    const hadPaymentHeader = Boolean(paymentHeader);
    const latencyMs = Date.now() - startedAt;
    const country = c.req.header("x-vercel-ip-country") || "";
    const userAgent = (c.req.header("user-agent") || "").slice(0, 160);

    // 1) Interacciones HTTP 402 o intentos de pago fallidos
    if (status === 402 || (status >= 400 && hadPaymentHeader)) {
      if (!hadPaymentHeader && isInternalMcpRequest(userAgent)) {
        return;
      }
      const eventType: InteractionEventType = hadPaymentHeader
        ? "x402_payment_failed"
        : "x402_challenge";
      if (hadPaymentHeader) {
        runtimeStats.payment_failed += 1;
        bumpEndpointStat(endpoint, "payment_failed");
      } else {
        runtimeStats.challenges_402 += 1;
        bumpEndpointStat(endpoint, "challenges_402");
      }

      try {
        await dispatchInteractionEvent({
          timestamp_utc: now.toISOString(),
          timestamp_vet: formatVetTimestamp(now),
          event_type: eventType,
          endpoint,
          query: url.search || "",
          tool_name: "",
          status,
          had_payment_header: hadPaymentHeader,
          price_usd: priceUsd,
          latency_ms: latencyMs,
          country,
          user_agent: userAgent,
          detail: hadPaymentHeader
            ? `payment_rejected_http_${status}`
            : "402_payment_required",
        });
      } catch (err) {
        console.error(
          "interaction-hook dispatch error:",
          err instanceof Error ? err.message : String(err)
        );
      }
      return;
    }

    if (status < 200 || status >= 300) {
      return;
    }

    // 2) Consumo autorizado vía API key prepagada (bypass x402)
    const authMode = c.res.headers.get("x-auth-mode");
    if (authMode === "prepaid-api-key") {
      const keyLabel = c.res.headers.get("x-api-key-label") || "prepaid_client";
      const keyTier = c.res.headers.get("x-api-key-tier") || "prepaid";
      runtimeStats.api_key_calls += 1;
      runtimeStats.sales_200 += 1;
      bumpEndpointStat(endpoint, "sales");

      const sale: SaleEvent = {
        timestamp_utc: now.toISOString(),
        timestamp_vet: formatVetTimestamp(now),
        endpoint,
        query: url.search || "",
        price_usd: priceUsd,
        amount_usdc: parseUsdPrice(priceUsd),
        network: "prepaid_api_key",
        tx_hash: `key:${keyTier}`,
        buyer: keyLabel,
        status,
        latency_ms: latencyMs,
        country,
        user_agent: userAgent,
      };

      try {
        await dispatchSaleEvent(sale);
      } catch (err) {
        console.error(
          "sales-hook api-key dispatch error:",
          err instanceof Error ? err.message : String(err)
        );
      }
      return;
    }

    const settleHeader =
      c.res.headers.get("payment-response") || c.res.headers.get("x-payment-response");
    if (!settleHeader) {
      return;
    }

    const settled = decodeBase64Json<DecodedSettleResponse>(settleHeader);
    if (settled && settled.success === false) {
      runtimeStats.payment_failed += 1;
      bumpEndpointStat(endpoint, "payment_failed");
      try {
        await dispatchInteractionEvent({
          timestamp_utc: now.toISOString(),
          timestamp_vet: formatVetTimestamp(now),
          event_type: "x402_payment_failed",
          endpoint,
          query: url.search || "",
          tool_name: "",
          status,
          had_payment_header: hadPaymentHeader,
          price_usd: priceUsd,
          latency_ms: latencyMs,
          country,
          user_agent: userAgent,
          detail: "settlement_returned_success_false",
        });
      } catch {
        // continuar
      }
      return;
    }

    const paymentPayload = decodeBase64Json<DecodedPaymentPayload>(paymentHeader);
    const rawAtomic = settled?.amount || paymentPayload?.payload?.authorization?.value;
    const atomicNum = rawAtomic ? Number(rawAtomic) : NaN;
    const amountUsdc =
      Number.isFinite(atomicNum) && atomicNum > 0
        ? Number((atomicNum / 1e6).toFixed(6))
        : parseUsdPrice(priceUsd);

    runtimeStats.sales_200 += 1;
    bumpEndpointStat(endpoint, "sales");

    const sale: SaleEvent = {
      timestamp_utc: now.toISOString(),
      timestamp_vet: formatVetTimestamp(now),
      endpoint,
      query: url.search || "",
      price_usd: priceUsd,
      amount_usdc: amountUsdc,
      network: settled?.network || cfg.network,
      tx_hash: settled?.transaction || "",
      buyer: settled?.payer || paymentPayload?.payload?.authorization?.from || "",
      status,
      latency_ms: latencyMs,
      country,
      user_agent: userAgent,
    };

    try {
      await dispatchSaleEvent(sale);
    } catch (err) {
      console.error("sales-hook dispatch error:", err instanceof Error ? err.message : String(err));
    }
  };
}
