import { Hono } from "hono";
import { cors } from "hono/cors";
import { paymentMiddleware, x402ResourceServer } from "@x402/hono";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { ExactSvmScheme } from "@x402/svm/exact/server";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { declareDiscoveryExtension } from "@x402/extensions/bazaar";
import {
  extractApiKey,
  isPrepaidApiKeyConfigured,
  validatePrepaidApiKey,
} from "./api-keys.js";
import { loadMarketData } from "./data.js";
import {
  renderLandingHtml,
  type LandingBvcPreview,
  type LandingCountryPreview,
  type LandingLiquidityPreview,
} from "./landing.js";
import { handleMcpJsonRpc, MCP_TOOLS } from "./mcp.js";
import {
  applySecurityHeaders,
  checkFailedAuthRateLimit,
  generateCspNonce,
  getClientIp,
  recordFailedAuthAttempt,
} from "./security.js";
import {
  buildLlmsTxt,
  buildOpenApiSpec,
  buildWellKnownArd,
  buildWellKnownX402,
  type X402RuntimeConfig,
} from "./openapi.js";
import {
  createSalesTrackingMiddleware,
  getRuntimeStats,
  isInteractionsHookConfigured,
  isSalesHookConfigured,
  trackDemoInteraction,
  trackMcpRpcInteraction,
} from "./sales-hook.js";

try {
  process.loadEnvFile?.();
} catch {
  // .env opcional (en Vercel las variables vienen del entorno)
}

function normalizeAddress(raw: string | undefined): `0x${string}` {
  const val = (raw || "").replace(/\s+/g, "");
  if (/^0x[a-fA-F0-9]{40}$/.test(val)) {
    return val as `0x${string}`;
  }
  return "0x000000000000000000000000000000000000dEaD";
}

function normalizeSolanaAddress(raw: string | undefined): string | null {
  const val = (raw || "").replace(/\s+/g, "");
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(val)) {
    return val;
  }
  return null;
}

function normalizeNetwork(raw: string | undefined): `${string}:${string}` {
  const val = (raw || "eip155:84532").replace(/\s+/g, "");
  if (val === "base") return "eip155:8453";
  if (val === "base-sepolia") return "eip155:84532";
  if (val.includes(":")) return val as `${string}:${string}`;
  return "eip155:84532";
}

function normalizeSolanaNetwork(
  raw: string | undefined,
  evmNetwork: `${string}:${string}`
): `${string}:${string}` {
  const val = (raw || "").replace(/\s+/g, "");
  if (val === "solana" || val === "mainnet" || val === "solana-mainnet") {
    return "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";
  }
  if (val === "solana-devnet" || val === "devnet") {
    return "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1";
  }
  if (val.startsWith("solana:")) return val as `${string}:${string}`;
  return evmNetwork === "eip155:8453"
    ? "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp"
    : "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1";
}

export function getRuntimeConfig(): X402RuntimeConfig {
  const network = normalizeNetwork(process.env.X402_NETWORK);
  return {
    payTo: normalizeAddress(process.env.PAY_TO_ADDRESS),
    network,
    solanaPayTo: normalizeSolanaAddress(process.env.SOLANA_PAY_TO_ADDRESS),
    solanaNetwork: normalizeSolanaNetwork(process.env.X402_SOLANA_NETWORK, network),
    facilitatorUrl: (process.env.X402_FACILITATOR_URL || "https://facilitator.payai.network").replace(/\s+/g, ""),
    prices: {
      bcv: process.env.PRICE_BCV || "$0.005",
      bvc: process.env.PRICE_BVC || "$0.01",
      crypto: process.env.PRICE_CRYPTO || "$0.005",
      cryptoSignals: process.env.PRICE_CRYPTO_SIGNALS || "$0.005",
      liquidity: process.env.PRICE_LIQUIDITY || "$0.01",
      latamFx: process.env.PRICE_LATAM_FX || "$0.01",
      latamFxAnomalies: process.env.PRICE_LATAM_FX_ANOMALIES || "$0.01",
      predictions: process.env.PRICE_PREDICTIONS || "$0.005",
      ecosystem: process.env.PRICE_ECOSYSTEM || "$0.015",
    },
  };
}

export function createApp() {
  const app = new Hono();
  const cfg = getRuntimeConfig();

  app.use(
    "*",
    cors({
      origin: "*",
      allowMethods: ["GET", "POST", "OPTIONS"],
      allowHeaders: [
        "Content-Type",
        "Accept",
        "Authorization",
        "X-API-Key",
        "PAYMENT-SIGNATURE",
        "X-PAYMENT",
      ],
      exposeHeaders: [
        "PAYMENT-REQUIRED",
        "PAYMENT-RESPONSE",
        "X-PAYMENT-RESPONSE",
        "X-Auth-Mode",
        "X-Api-Key-Label",
        "X-Api-Key-Tier",
      ],
    })
  );

  // Global security headers for every response (HTML landing overrides CSP with per-request nonce)
  app.use("*", async (c, next) => {
    await next();
    const ct = c.res.headers.get("content-type") || "";
    if (!ct.includes("text/html")) {
      applySecurityHeaders(c, { isHtml: false });
    }
  });

  const facilitatorClient = new HTTPFacilitatorClient({
    url: cfg.facilitatorUrl,
  });

  const resourceServer = new x402ResourceServer(facilitatorClient).register(
    cfg.network,
    new ExactEvmScheme()
  );
  if (cfg.solanaPayTo) {
    resourceServer.register(cfg.solanaNetwork, new ExactSvmScheme());
  }

  const buildAccepts = (price: string) => {
    const evmOption = {
      scheme: "exact" as const,
      price,
      network: cfg.network,
      payTo: cfg.payTo,
    };
    if (!cfg.solanaPayTo) {
      return evmOption;
    }
    return [
      evmOption,
      {
        scheme: "exact" as const,
        price,
        network: cfg.solanaNetwork,
        payTo: cfg.solanaPayTo,
      },
    ];
  };

  // Rechazar placeholders literales (ej. /api/v1/bvc/{ticker}) antes de cobrar HTTP 402
  app.use("/api/v1/bvc/:ticker", async (c, next) => {
    let raw = c.req.param("ticker") || "";
    try {
      raw = decodeURIComponent(raw);
    } catch {
      // mantener valor original si el encoding es inválido
    }
    const cleaned = raw.trim();
    if (!cleaned || /[{}<>:\s]/.test(cleaned) || cleaned.toUpperCase() === "TICKER") {
      return c.json(
        {
          error: "Invalid BVC ticker placeholder",
          received: cleaned,
          hint: "Replace {ticker} with a real Caracas Stock Exchange symbol (e.g. /api/v1/bvc/BVCC, /api/v1/bvc/BNC, /api/v1/bvc/BPV, /api/v1/bvc/RST).",
          catalog: "/api/v1/bvc",
        },
        400
      );
    }
    await next();
  });

  // Hook de registro de ventas (se ejecuta antes de paymentMiddleware para capturar
  // ruta exacta + query + tx_hash + buyer una vez liquidado el pago con HTTP 2xx)
  app.use("/api/v1/*", createSalesTrackingMiddleware(cfg));

  // Middleware x402 v2 solo para rutas pagas /api/v1/* (con bypass si hay X-API-Key prepagada válida)
  const x402PayMiddleware = paymentMiddleware(
      {
        "GET /api/v1/bcv": {
          accepts: buildAccepts(cfg.prices.bcv),
          description: "Venezuela BCV official USD/EUR FX, Binance P2P USDT/VES & spread history",
          mimeType: "application/json",
          extensions: {
            ...declareDiscoveryExtension({
              input: { days: "30" },
              inputSchema: {
                properties: {
                  days: { type: "string", description: "Number of historical days to return (1-365)" },
                },
              },
              output: {
                example: { market: "BCV_FX_VE", latest: { usd_bcv: 918.77, usdt_p2p_mid: 1090.5, spread_vs_bcv_pct: 18.7 } },
              },
            }),
          },
        },
        "GET /api/v1/latam-fx": {
          accepts: buildAccepts(cfg.prices.latamFx),
          description: "LatAm FX official vs parallel vs Binance USDT P2P across 8 countries with evidence & 30d history",
          mimeType: "application/json",
          extensions: {
            ...declareDiscoveryExtension({
              input: { country: "AR" },
              inputSchema: {
                properties: {
                  country: { type: "string", description: "Optional ISO country code (VE, AR, CO, BR, MX, CL, PE, BO)" },
                },
              },
              output: {
                example: { market: "LATAM_FX_P2P", count: 8, countries: [{ code: "AR", official_usd: 1655, usdt_p2p_mid: 1764.2, spread_vs_official_pct: 6.6, anomaly_level: "elevated" }] },
              },
            }),
          },
        },
        "GET /api/v1/latam-fx/anomalies": {
          accepts: buildAccepts(cfg.prices.latamFxAnomalies),
          description: "Ranked LatAm FX spread anomalies, severity scores, daily jumps & auditable evidence across 8 countries",
          mimeType: "application/json",
          extensions: {
            ...declareDiscoveryExtension({
              input: { minLevel: "elevated" },
              inputSchema: {
                properties: {
                  minLevel: { type: "string", description: "Optional minimum severity filter (all, elevated, high, extreme)" },
                  country: { type: "string", description: "Optional ISO country code filter (VE, AR, CO, BR, MX, CL, PE, BO)" },
                },
              },
              output: {
                example: {
                  market: "LATAM_FX_ANOMALIES",
                  alert_count: 2,
                  alerts: [{ code: "VE", spread_vs_official_pct: 16.83, anomaly_level: "extreme", anomaly_score: 69 }],
                },
              },
            }),
          },
        },
        "GET /api/v1/bvc": {
          accepts: buildAccepts(cfg.prices.bvc),
          description: "Bolsa de Valores de Caracas (BVC) equities in VES, USD BCV & USD P2P",
          mimeType: "application/json",
          extensions: {
            ...declareDiscoveryExtension({
              input: { onlyPriced: "true" },
              inputSchema: {
                properties: {
                  onlyPriced: { type: "string", description: "Set 'true' to return only tickers with active quotes" },
                },
              },
              output: {
                example: { market: "BVC_CARACAS", coverage: { catalog_total: 38, live_quotes: 31 } },
              },
            }),
          },
        },
        "GET /api/v1/bvc/[ticker]": {
          accepts: buildAccepts(cfg.prices.bvc),
          description: "Single Bolsa de Valores de Caracas ticker in VES, USD BCV & USD P2P",
          mimeType: "application/json",
          extensions: {
            ...declareDiscoveryExtension({
              pathParams: { ticker: "BVCC" },
              pathParamsSchema: {
                properties: {
                  ticker: { type: "string", description: "BVC ticker symbol (e.g. BVCC, BNC, BPV, RST)" },
                },
                required: ["ticker"],
              },
              output: {
                example: { market: "BVC_CARACAS", stock: { ticker: "BVCC", price_ves: 930, price_usd_bcv: 1.0122, price_usd_p2p: 0.854 } },
              },
            }),
          },
        },
        "GET /api/v1/crypto": {
          accepts: buildAccepts(cfg.prices.crypto),
          description: "Global crypto spot prices, 24h volume & perpetual funding rates",
          mimeType: "application/json",
          extensions: {
            ...declareDiscoveryExtension({
              input: { symbol: "BTC" },
              inputSchema: {
                properties: {
                  symbol: { type: "string", description: "Optional base symbol filter (e.g. BTC, ETH, SOL)" },
                },
              },
              output: {
                example: { market: "CRYPTO_GLOBAL", count: 12, assets: [{ symbol: "BTCUSDT", price_usd: 60559.67, funding_rate_pct: -0.001 }] },
              },
            }),
          },
        },
        "GET /api/v1/crypto/signals": {
          accepts: buildAccepts(cfg.prices.cryptoSignals),
          description: "Pre-computed crypto technical signals (RSI 14, EMA 20/50/200, ATR%, S/R, funding)",
          mimeType: "application/json",
          extensions: {
            ...declareDiscoveryExtension({
              input: { symbol: "BTC", trend: "bearish" },
              inputSchema: {
                properties: {
                  symbol: { type: "string", description: "Optional base symbol filter (e.g. BTC, ETH, SOL)" },
                  trend: { type: "string", description: "Optional trend filter (bullish, bearish, neutral)" },
                },
              },
              output: {
                example: { market: "CRYPTO_TECHNICAL_SIGNALS", signals: [{ base: "BTC", rsi_14_1d: 25.63, trend: "bearish" }] },
              },
            }),
          },
        },
        "GET /api/v1/liquidity": {
          accepts: buildAccepts(cfg.prices.liquidity),
          description: "Multi-exchange crypto derivatives liquidity: liquidation magnet clusters, OI, funding, top L/S & squeeze risk score",
          mimeType: "application/json",
          extensions: {
            ...declareDiscoveryExtension({
              input: { symbol: "BTC", squeezeRisk: "long_squeeze" },
              inputSchema: {
                properties: {
                  symbol: { type: "string", description: "Optional base symbol or pair filter (e.g. BTC, ETH, SOL, BNB)" },
                  squeezeRisk: { type: "string", description: "Optional squeeze risk filter (long_squeeze, short_squeeze, neutral)" },
                },
              },
              output: {
                example: {
                  market: "CRYPTO_DERIVATIVES_LIQUIDITY",
                  assets: [
                    {
                      symbol: "BTC",
                      price_usd: 59700.3,
                      signal: { squeeze_risk: "long_squeeze", risk_score: 58, crowded_side: "longs" },
                    },
                  ],
                },
              },
            }),
          },
        },
        "GET /api/v1/predictions": {
          accepts: buildAccepts(cfg.prices.predictions),
          description: "Most liquid Polymarket prediction markets with live probabilities & 24h volume",
          mimeType: "application/json",
          extensions: {
            ...declareDiscoveryExtension({
              input: { topic: "crypto", limit: "15" },
              inputSchema: {
                properties: {
                  topic: { type: "string", description: "Topic filter (all, crypto, macro, latam, politics, sports)" },
                  limit: { type: "string", description: "Max markets to return (1-40)" },
                },
              },
              output: {
                example: { market: "PREDICTION_MARKETS_POLYMARKET", count: 40 },
              },
            }),
          },
        },
        "GET /api/v1/ecosystem": {
          accepts: buildAccepts(cfg.prices.ecosystem),
          description: "Unified cross-market snapshot (BCV + LatAm FX + BVC + Crypto + Signals + Polymarket)",
          mimeType: "application/json",
          extensions: {
            ...declareDiscoveryExtension({
              input: { sections: "all" },
              inputSchema: {
                properties: {
                  sections: { type: "string", description: "Section filter (all, fx, latam, bvc, crypto, signals, predictions, ratios)" },
                },
              },
              output: {
                example: { ecosystem: "latam-x402", cross_market_metrics: { venezuela_fx_spread_pct: 15.7, highest_latam_spread_pct: 15.7 } },
              },
            }),
          },
        },
      },
      resourceServer
    );

  app.use("/api/v1/*", async (c, next) => {
    const rawKey = extractApiKey((name) => c.req.header(name));
    if (!rawKey) {
      return x402PayMiddleware(c, next);
    }

    const clientIp = getClientIp((name) => c.req.header(name));
    const rlBefore = checkFailedAuthRateLimit(clientIp);
    if (rlBefore.blocked) {
      c.header("Retry-After", String(rlBefore.retryAfterSec));
      return c.json(
        {
          error: "Too many invalid API key attempts",
          retry_after_seconds: rlBefore.retryAfterSec,
        },
        429
      );
    }

    const check = validatePrepaidApiKey(rawKey);
    if (!check.valid) {
      const rlAfter = recordFailedAuthAttempt(clientIp);
      if (rlAfter.blocked) {
        c.header("Retry-After", String(rlAfter.retryAfterSec));
      }
      return c.json(
        {
          error: check.reason === "expired" ? "Prepaid API key expired" : "Invalid prepaid API key",
          reason: check.reason,
          hint: "Send a valid X-API-Key (or Authorization: Bearer <key>), check /api/key/status, or omit the header to pay per call via x402 USDC (Base/Solana).",
        },
        401
      );
    }

    await next();
    c.header("X-Auth-Mode", "prepaid-api-key");
    c.header("X-Api-Key-Label", check.label || "prepaid_client");
    c.header("X-Api-Key-Tier", check.tier || "prepaid");
  });

  // -------------------------------------------------------------------------
  // Rutas gratuitas (descubrimiento, landing HTML y muestras reales para humanos y agentes)
  // -------------------------------------------------------------------------
  app.get("/", async (c) => {
    const origin = new URL(c.req.url).origin;
    const accept = c.req.header("accept") || "";
    const forceJson = c.req.query("format") === "json";
    c.header("Vary", "Accept");

    if (!forceJson && accept.includes("text/html")) {
      const [{ data: fx }, { data: bvc }, { data: liq }] = await Promise.all([
        loadMarketData<{
          updated_at_utc?: string;
          countries?: LandingCountryPreview[];
        }>("latam-fx.json"),
        loadMarketData<{
          coverage?: { catalog_total?: number; live_quotes?: number };
          fx_reference?: { usd_bcv?: number | null; usdt_p2p_mid?: number | null };
          market_summary?: { turnover_usd_bcv?: number | null };
          stocks?: Array<{
            ticker: string;
            name: string;
            price_ves: number | null;
            price_usd_bcv: number | null;
            price_usd_p2p: number | null;
            change_pct: number | null;
            turnover_usd_bcv?: number | null;
          }>;
        }>("bvc.json"),
        loadMarketData<{
          market_context?: {
            tracked_open_interest_usd?: number | null;
            tracked_volume_24h_usd?: number | null;
            fear_greed_index?: number | null;
            global_long_ratio?: number | null;
            global_short_ratio?: number | null;
            btc_dominance_pct?: number | null;
          };
          count?: number;
        }>("liquidity.json"),
      ]);

      const bvcPreview: LandingBvcPreview | null = bvc
        ? {
            catalog_total: bvc.coverage?.catalog_total ?? 38,
            live_quotes: bvc.coverage?.live_quotes ?? 0,
            usd_bcv: bvc.fx_reference?.usd_bcv ?? null,
            usdt_p2p_mid: bvc.fx_reference?.usdt_p2p_mid ?? null,
            turnover_usd_bcv: bvc.market_summary?.turnover_usd_bcv ?? null,
            sample_stocks: (bvc.stocks || [])
              .filter((s) => s.price_ves !== null)
              .slice()
              .sort((a, b) => (b.turnover_usd_bcv || 0) - (a.turnover_usd_bcv || 0))
              .slice(0, 2),
          }
        : null;

      const liquidityPreview: LandingLiquidityPreview | null = liq?.market_context
        ? {
            tracked_open_interest_usd: liq.market_context.tracked_open_interest_usd ?? null,
            tracked_volume_24h_usd: liq.market_context.tracked_volume_24h_usd ?? null,
            fear_greed_index: liq.market_context.fear_greed_index ?? null,
            global_long_ratio: liq.market_context.global_long_ratio ?? null,
            global_short_ratio: liq.market_context.global_short_ratio ?? null,
            btc_dominance_pct: liq.market_context.btc_dominance_pct ?? null,
            assets_count: liq.count ?? 4,
          }
        : null;

      const nonce = generateCspNonce();
      // Fresh per-request CSP nonce requires non-shared caching for HTML
      c.header("Cache-Control", "private, no-store");
      applySecurityHeaders(c, { isHtml: true, nonce });
      return c.html(
        renderLandingHtml({
          origin,
          cfg,
          nonce,
          updatedAtUtc: fx?.updated_at_utc ?? null,
          countries: Array.isArray(fx?.countries) ? fx.countries : [],
          bvcPreview,
          liquidityPreview,
        })
      );
    }

    c.header("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
    return c.json({
      name: "latam-x402",
      version: "1.7.0",
      description:
        "LatAm FX Evidence & Market Data API (8-country LatAm FX/P2P & anomalies, Venezuela BCV & Bolsa de Caracas, Multi-exchange Crypto Liquidity & Signals, and Polymarket) monetized via x402 USDC on Base & Solana or Prepaid API Keys.",
      protocol: "x402-v2",
      auth_modes: ["x402-v2", "prepaid-api-key"],
      network: cfg.network,
      networks: cfg.solanaPayTo ? [cfg.network, cfg.solanaNetwork] : [cfg.network],
      facilitator: cfg.facilitatorUrl,
      docs: `${origin}/api/docs`,
      openapi: `${origin}/openapi.json`,
      x402Manifest: `${origin}/.well-known/x402.json`,
      ard: `${origin}/.well-known/ard.json`,
      llms: `${origin}/llms.txt`,
      mcp: `${origin}/api/mcp`,
      health: `${origin}/api/health`,
      key_status: `${origin}/api/key/status`,
      free_demos: {
        latam_fx_sample: `${origin}/api/demo/latam-fx`,
        bcv_sample: `${origin}/api/demo/bcv`,
      },
      pricing: cfg.prices,
    });
  });

  app.get("/api/demo/latam-fx", async (c) => {
    const startedAt = Date.now();
    c.header("Cache-Control", "public, s-maxage=120, stale-while-revalidate=300");
    const origin = new URL(c.req.url).origin;
    const { data } = await loadMarketData<{
      updated_at_utc?: string;
      sources?: string[];
      anomalies_summary?: unknown;
      countries?: Array<Record<string, unknown> & { code: string }>;
    }>("latam-fx.json");
    if (!data) return c.json({ error: "LatAm FX dataset not synced yet" }, 503);

    const sampleCodes = new Set(["VE", "AR"]);
    const sampleCountries = (data.countries || []).filter((x) => sampleCodes.has(x.code));

    await trackDemoInteraction({
      endpoint: "/api/demo/latam-fx",
      query: new URL(c.req.url).search || "",
      latencyMs: Date.now() - startedAt,
      country: c.req.header("x-vercel-ip-country") || "",
      userAgent: c.req.header("user-agent") || "",
    });

    return c.json({
      demo: true,
      market: "LATAM_FX_P2P_SAMPLE",
      updated_at_utc: data.updated_at_utc,
      sources: data.sources,
      sample_note:
        "Free live preview limited to 2 of 8 LatAm countries (VE, AR) without 30-day history. Pay via x402 for all 8 countries (VE, AR, CO, BR, MX, CL, PE, BO) and full anomaly radar.",
      count: sampleCountries.length,
      total_countries_in_paid_api: (data.countries || []).length,
      countries: sampleCountries,
      upgrade: {
        full_latam_fx: { url: `${origin}/api/v1/latam-fx`, price: cfg.prices.latamFx, network: cfg.network },
        anomalies_radar: { url: `${origin}/api/v1/latam-fx/anomalies`, price: cfg.prices.latamFxAnomalies, network: cfg.network },
      },
    });
  });

  app.get("/api/demo/bcv", async (c) => {
    const startedAt = Date.now();
    c.header("Cache-Control", "public, s-maxage=120, stale-while-revalidate=300");
    const origin = new URL(c.req.url).origin;
    const { data } = await loadMarketData<{
      updated_at_utc?: string;
      sources?: string[];
      latest?: Record<string, unknown>;
      history?: unknown[];
    }>("bcv.json");
    if (!data) return c.json({ error: "BCV dataset not synced yet" }, 503);

    await trackDemoInteraction({
      endpoint: "/api/demo/bcv",
      query: new URL(c.req.url).search || "",
      latencyMs: Date.now() - startedAt,
      country: c.req.header("x-vercel-ip-country") || "",
      userAgent: c.req.header("user-agent") || "",
    });

    return c.json({
      demo: true,
      market: "BCV_FX_VE_SAMPLE",
      updated_at_utc: data.updated_at_utc,
      sources: data.sources,
      sample_note:
        "Free live snapshot without rolling daily history. Pay via x402 for full daily history (?days=30..365) or Caracas Stock Exchange (BVC) USD valuations.",
      latest: data.latest || null,
      history_days_available_in_paid_api: Array.isArray(data.history) ? data.history.length : 0,
      upgrade: {
        bcv_full_history: { url: `${origin}/api/v1/bcv?days=30`, price: cfg.prices.bcv, network: cfg.network },
        bvc_equities: { url: `${origin}/api/v1/bvc?onlyPriced=true`, price: cfg.prices.bvc, network: cfg.network },
      },
    });
  });

  app.get("/api/health", async (c) => {
    const [bcv, latamFx, bvc, crypto, signals, liquidity, predictions, eco] = await Promise.all([
      loadMarketData<{ updated_at_utc?: string }>("bcv.json"),
      loadMarketData<{ updated_at_utc?: string }>("latam-fx.json"),
      loadMarketData<{ updated_at_utc?: string }>("bvc.json"),
      loadMarketData<{ updated_at_utc?: string }>("crypto.json"),
      loadMarketData<{ updated_at_utc?: string }>("crypto-signals.json"),
      loadMarketData<{ updated_at_utc?: string }>("liquidity.json"),
      loadMarketData<{ updated_at_utc?: string }>("predictions.json"),
      loadMarketData<{ updated_at_utc?: string }>("ecosystem.json"),
    ]);
    c.header("Cache-Control", "public, s-maxage=60, stale-while-revalidate=120");
    const nowMs = Date.now();
    const feedMeta = (item: { source: string; data: { updated_at_utc?: string } | null }) => {
      const updated = item.data?.updated_at_utc ?? null;
      const parsed = updated ? Date.parse(updated) : NaN;
      const ageSeconds = Number.isFinite(parsed) ? Math.max(0, Math.round((nowMs - parsed) / 1000)) : null;
      return {
        source: item.source,
        updated_at_utc: updated,
        age_seconds: ageSeconds,
        stale: ageSeconds === null ? true : ageSeconds > 86400,
      };
    };
    return c.json({
      status: "ok",
      service: "latam-x402",
      version: "1.7.0",
      now_utc: new Date(nowMs).toISOString(),
      x402: {
        network: cfg.network,
        networks: cfg.solanaPayTo ? [cfg.network, cfg.solanaNetwork] : [cfg.network],
        facilitator: cfg.facilitatorUrl,
        wallet_configured: cfg.payTo !== "0x000000000000000000000000000000000000dEaD",
        solana_wallet_configured: Boolean(cfg.solanaPayTo),
        prepaid_api_keys_configured: isPrepaidApiKeyConfigured(),
        sales_hook: isSalesHookConfigured(),
        interactions_hook: isInteractionsHookConfigured(),
      },
      runtime_stats: getRuntimeStats(),
      feeds: {
        bcv: feedMeta(bcv),
        latam_fx: feedMeta(latamFx),
        bvc: feedMeta(bvc),
        crypto: feedMeta(crypto),
        crypto_signals: feedMeta(signals),
        liquidity: feedMeta(liquidity),
        predictions: feedMeta(predictions),
        ecosystem: feedMeta(eco),
      },
    });
  });

  app.get("/api/docs", (c) => {
    const origin = new URL(c.req.url).origin;
    c.header("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
    return c.json(buildOpenApiSpec(origin, cfg));
  });

  app.get("/api/openapi.json", (c) => {
    const origin = new URL(c.req.url).origin;
    c.header("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
    return c.json(buildOpenApiSpec(origin, cfg));
  });

  app.get("/openapi.json", (c) => {
    const origin = new URL(c.req.url).origin;
    c.header("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
    return c.json(buildOpenApiSpec(origin, cfg));
  });

  app.get("/.well-known/x402.json", (c) => {
    const origin = new URL(c.req.url).origin;
    c.header("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
    return c.json(buildWellKnownX402(origin, cfg));
  });

  app.get("/.well-known/x402", (c) => {
    const origin = new URL(c.req.url).origin;
    c.header("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
    return c.json(buildWellKnownX402(origin, cfg));
  });

  app.get("/.well-known/ard.json", (c) => {
    const origin = new URL(c.req.url).origin;
    c.header("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
    return c.json(buildWellKnownArd(origin, cfg));
  });

  app.get("/llms.txt", (c) => {
    const origin = new URL(c.req.url).origin;
    c.header("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
    return c.text(buildLlmsTxt(origin, cfg));
  });

  const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0B1220"/><circle cx="32" cy="32" r="22" fill="none" stroke="#2563EB" stroke-width="4"/><text x="32" y="38" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="18" fill="#38BDF8">402</text></svg>`;

  app.get("/favicon.svg", (c) => {
    c.header("Cache-Control", "public, max-age=86400");
    c.header("Content-Type", "image/svg+xml");
    return c.body(faviconSvg);
  });

  app.get("/favicon.ico", (c) => {
    c.header("Cache-Control", "public, max-age=86400");
    c.header("Content-Type", "image/svg+xml");
    return c.body(faviconSvg);
  });

  // Endpoint gratuito para verificar estado de una Prepaid API Key (sin consumir cuota)
  app.get("/api/key/status", (c) => {
    c.header("Cache-Control", "no-store");
    const clientIp = getClientIp((name) => c.req.header(name));
    const rlBefore = checkFailedAuthRateLimit(clientIp);
    if (rlBefore.blocked) {
      c.header("Retry-After", String(rlBefore.retryAfterSec));
      return c.json(
        {
          valid: false,
          reason: "rate_limited",
          retry_after_seconds: rlBefore.retryAfterSec,
        },
        429
      );
    }
    const rawKey = extractApiKey((name) => c.req.header(name));
    if (!rawKey) {
      return c.json(
        {
          valid: false,
          reason: "missing",
          hint: "Pass your key in the X-API-Key header (or Authorization: Bearer <key>). Request a prepaid/trial key at viillarroel1961@gmail.com.",
        },
        400
      );
    }
    const check = validatePrepaidApiKey(rawKey);
    if (!check.valid) {
      const rlAfter = recordFailedAuthAttempt(clientIp);
      if (rlAfter.blocked) {
        c.header("Retry-After", String(rlAfter.retryAfterSec));
      }
      return c.json(
        {
          valid: false,
          reason: check.reason,
          ...(check.expires_at ? { expires_at: check.expires_at } : {}),
        },
        401
      );
    }
    return c.json({
      valid: true,
      auth_mode: "prepaid-api-key",
      label: check.label,
      tier: check.tier,
      expires_at: check.expires_at,
      mcp_ready: true,
      endpoints: [
        "/api/v1/latam-fx",
        "/api/v1/latam-fx/anomalies",
        "/api/v1/bcv",
        "/api/v1/bvc",
        "/api/v1/bvc/{ticker}",
        "/api/v1/crypto",
        "/api/v1/crypto/signals",
        "/api/v1/liquidity",
        "/api/v1/predictions",
        "/api/v1/ecosystem",
      ],
    });
  });

  // Remote Streamable HTTP MCP endpoint (JSON-RPC 2.0)
  app.get("/api/mcp", (c) => {
    const origin = new URL(c.req.url).origin;
    c.header("Cache-Control", "public, s-maxage=300");
    return c.json({
      name: "latam-x402-mcp",
      version: "1.7.0",
      transport: "streamable-http",
      endpoint: `${origin}/api/mcp`,
      auth_modes: ["free-tools", "prepaid-api-key (X-API-Key)", "x402-v2 (PAYMENT-SIGNATURE)"],
      toolsCount: MCP_TOOLS.length,
      docs: `${origin}/api/docs`,
    });
  });

  app.post("/api/mcp", async (c) => {
    c.header("Cache-Control", "no-store");
    const startedAt = Date.now();
    try {
      const origin = new URL(c.req.url).origin;
      const body = await c.req.json();
      const paymentSig =
        c.req.header("payment-signature") || c.req.header("x-payment") || undefined;
      const apiKey = extractApiKey((name) => c.req.header(name)) || undefined;
      const country = c.req.header("x-vercel-ip-country") || "";
      const userAgent = c.req.header("user-agent") || "";

      if (Array.isArray(body)) {
        const responses = (
          await Promise.all(
            body.map(async (item) => {
              const res = await handleMcpJsonRpc(item, {
                apiBaseUrl: origin,
                paymentSignatureHeader: paymentSig,
                apiKey,
                userAgent: "latam-x402-internal-mcp/1.7.0",
              });
              await trackMcpRpcInteraction({
                method: String(item?.method || ""),
                toolName: String(item?.params?.name || ""),
                result: res,
                hadPaymentHeader: Boolean(paymentSig || apiKey),
                latencyMs: Date.now() - startedAt,
                country,
                userAgent,
              });
              return res;
            })
          )
        ).filter((r) => r !== null);
        return c.json(responses);
      }

      const res = await handleMcpJsonRpc(body, {
        apiBaseUrl: origin,
        paymentSignatureHeader: paymentSig,
        apiKey,
        userAgent: "latam-x402-internal-mcp/1.7.0",
      });
      await trackMcpRpcInteraction({
        method: String(body?.method || ""),
        toolName: String(body?.params?.name || ""),
        result: res,
        hadPaymentHeader: Boolean(paymentSig || apiKey),
        latencyMs: Date.now() - startedAt,
        country,
        userAgent,
      });
      if (res === null) {
        return c.body(null, 202);
      }
      return c.json(res);
    } catch (err) {
      return c.json(
        {
          jsonrpc: "2.0",
          id: null,
          error: {
            code: -32700,
            message: `Invalid JSON-RPC payload: ${err instanceof Error ? err.message : String(err)}`,
          },
        },
        400
      );
    }
  });

  // -------------------------------------------------------------------------
  // Rutas pagas (/api/v1/*) protegidas por x402
  // -------------------------------------------------------------------------
  app.get("/api/v1/bcv", async (c) => {
    c.header("Cache-Control", "no-store");
    const { data } = await loadMarketData<{ history?: unknown[] } & Record<string, unknown>>(
      "bcv.json"
    );
    if (!data) return c.json({ error: "BCV dataset not synced yet" }, 503);

    const daysRaw = Number(c.req.query("days") || "30");
    const days = Number.isFinite(daysRaw) ? Math.min(Math.max(Math.floor(daysRaw), 1), 365) : 30;
    const history = Array.isArray(data.history) ? data.history.slice(-days) : [];
    return c.json({ ...data, history });
  });

  app.get("/api/v1/latam-fx", async (c) => {
    c.header("Cache-Control", "no-store");
    const { data } = await loadMarketData<{
      countries?: Array<{ code: string; currency: string }>;
      history_by_country?: Record<string, unknown[]>;
    } & Record<string, unknown>>("latam-fx.json");
    if (!data) return c.json({ error: "LatAm FX dataset not synced yet" }, 503);

    const country = (c.req.query("country") || "").trim().toUpperCase();
    const countries = Array.isArray(data.countries)
      ? country
        ? data.countries.filter((x) => x.code === country || x.currency === country)
        : data.countries
      : [];
    const history =
      country && data.history_by_country
        ? { [country]: data.history_by_country[country] || [] }
        : data.history_by_country;
    return c.json({ ...data, count: countries.length, countries, history_by_country: history });
  });

  app.get("/api/v1/latam-fx/anomalies", async (c) => {
    c.header("Cache-Control", "no-store");
    const { data } = await loadMarketData<{
      updated_at_utc?: string;
      sources?: string[];
      anomalies_summary?: Record<string, unknown>;
      countries?: Array<{
        code: string;
        country: string;
        currency: string;
        official_usd: number | null;
        parallel_usd: number | null;
        usdt_p2p_mid: number | null;
        spread_vs_official_pct: number | null;
        spread_change_24h_pp?: number | null;
        anomaly_level?: string;
        anomaly_score?: number;
        anomaly_reasons?: string[];
        confidence?: string;
        evidence?: Record<string, unknown>;
      }>;
    }>("latam-fx.json");
    if (!data) return c.json({ error: "LatAm FX dataset not synced yet" }, 503);

    const levelRank: Record<string, number> = { normal: 0, elevated: 1, high: 2, extreme: 3 };
    const minLevelRaw = (c.req.query("minLevel") || "all").trim().toLowerCase();
    const minRank = minLevelRaw in levelRank ? levelRank[minLevelRaw] : 0;
    const country = (c.req.query("country") || "").trim().toUpperCase();

    let items = [...(data.countries || [])].sort(
      (a, b) =>
        (b.anomaly_score || 0) - (a.anomaly_score || 0) ||
        Math.abs(b.spread_vs_official_pct || 0) - Math.abs(a.spread_vs_official_pct || 0)
    );
    if (country) {
      items = items.filter((x) => x.code === country || x.currency === country);
    }
    if (minRank > 0) {
      items = items.filter((x) => (levelRank[x.anomaly_level || "normal"] || 0) >= minRank);
    }

    const alerts = items.filter((x) => (x.anomaly_level || "normal") !== "normal");
    return c.json({
      market: "LATAM_FX_ANOMALIES",
      updated_at_utc: data.updated_at_utc,
      sources: data.sources || [],
      summary: data.anomalies_summary || null,
      count: items.length,
      alert_count: alerts.length,
      alerts,
      ranked_countries: items,
    });
  });

  app.get("/api/v1/bvc", async (c) => {
    c.header("Cache-Control", "no-store");
    const { data } = await loadMarketData<{
      stocks?: Array<{ price_ves: number | null; ticker: string }>;
    } & Record<string, unknown>>("bvc.json");
    if (!data) return c.json({ error: "BVC dataset not synced yet" }, 503);

    const onlyPriced = c.req.query("onlyPriced") === "true";
    const stocks = Array.isArray(data.stocks)
      ? onlyPriced
        ? data.stocks.filter((s) => s.price_ves !== null)
        : data.stocks
      : [];
    return c.json({ ...data, stocks });
  });

  app.get("/api/v1/bvc/:ticker", async (c) => {
    c.header("Cache-Control", "no-store");
    const ticker = decodeURIComponent(c.req.param("ticker") || "").trim().toUpperCase();
    const { data } = await loadMarketData<{
      updated_at_utc?: string;
      fx_reference?: unknown;
      stocks?: Array<{ ticker: string }>;
    }>("bvc.json");
    if (!data) return c.json({ error: "BVC dataset not synced yet" }, 503);

    const match = (data.stocks || []).find((s) => s.ticker.toUpperCase() === ticker);
    if (!match) {
      return c.json({ error: `Ticker '${ticker}' not found in BVC catalog` }, 404);
    }
    return c.json({
      market: "BVC_CARACAS",
      updated_at_utc: data.updated_at_utc,
      fx_reference: data.fx_reference,
      stock: match,
    });
  });

  app.get("/api/v1/crypto", async (c) => {
    c.header("Cache-Control", "no-store");
    const { data } = await loadMarketData<{
      assets?: Array<{ symbol: string; base: string }>;
    } & Record<string, unknown>>("crypto.json");
    if (!data) return c.json({ error: "Crypto dataset not synced yet" }, 503);

    const sym = (c.req.query("symbol") || "").trim().toUpperCase();
    const assets = Array.isArray(data.assets)
      ? sym
        ? data.assets.filter((a) => a.base === sym || a.symbol === sym)
        : data.assets
      : [];
    return c.json({ ...data, count: assets.length, assets });
  });

  app.get("/api/v1/crypto/signals", async (c) => {
    c.header("Cache-Control", "no-store");
    const { data } = await loadMarketData<{
      signals?: Array<{ symbol: string; base: string; trend: string }>;
    } & Record<string, unknown>>("crypto-signals.json");
    if (!data) return c.json({ error: "Crypto signals dataset not synced yet" }, 503);

    const sym = (c.req.query("symbol") || "").trim().toUpperCase();
    const trend = (c.req.query("trend") || "").trim().toLowerCase();
    let signals = Array.isArray(data.signals) ? data.signals : [];
    if (sym) signals = signals.filter((s) => s.base === sym || s.symbol === sym);
    if (trend) signals = signals.filter((s) => s.trend?.toLowerCase() === trend);
    return c.json({ ...data, count: signals.length, signals });
  });

  app.get("/api/v1/liquidity", async (c) => {
    c.header("Cache-Control", "no-store");
    const { data } = await loadMarketData<{
      assets?: Array<{ symbol: string; pair?: string; signal?: { squeeze_risk?: string } }>;
    } & Record<string, unknown>>("liquidity.json");
    if (!data) return c.json({ error: "Crypto liquidity dataset not synced yet" }, 503);

    const sym = (c.req.query("symbol") || "").trim().toUpperCase();
    const squeezeRisk = (c.req.query("squeezeRisk") || "").trim().toLowerCase();
    let assets = Array.isArray(data.assets) ? data.assets : [];
    if (sym) {
      assets = assets.filter(
        (a) => a.symbol.toUpperCase() === sym || (a.pair || "").toUpperCase() === sym
      );
    }
    if (squeezeRisk) {
      assets = assets.filter((a) => a.signal?.squeeze_risk?.toLowerCase() === squeezeRisk);
    }
    return c.json({ ...data, count: assets.length, assets });
  });

  app.get("/api/v1/nyse", (c) => {
    return c.json(
      {
        error: "Endpoint retired in v1.5.0",
        reason: "Removed to focus on specialized LatAm FX Evidence, BVC & Crypto Liquidity with clear data licensing.",
        alternatives: ["/api/v1/latam-fx", "/api/v1/latam-fx/anomalies", "/api/v1/bvc", "/api/v1/liquidity"],
      },
      410
    );
  });

  app.get("/api/v1/defi/yields", (c) => {
    return c.json(
      {
        error: "Endpoint retired in v1.5.0",
        reason: "Removed to comply with upstream licensing and focus on specialized LatAm FX Evidence & Crypto Liquidity.",
        alternatives: ["/api/v1/latam-fx", "/api/v1/latam-fx/anomalies", "/api/v1/liquidity", "/api/v1/crypto/signals"],
      },
      410
    );
  });

  app.get("/api/v1/predictions", async (c) => {
    c.header("Cache-Control", "no-store");
    const { data } = await loadMarketData<{
      markets?: Array<{ topic: string }>;
    } & Record<string, unknown>>("predictions.json");
    if (!data) return c.json({ error: "Predictions dataset not synced yet" }, 503);

    const topic = (c.req.query("topic") || "all").trim().toLowerCase();
    const limitRaw = Number(c.req.query("limit") || "20");
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.floor(limitRaw), 1), 40) : 20;
    let markets = Array.isArray(data.markets) ? data.markets : [];
    if (topic !== "all") markets = markets.filter((m) => m.topic?.toLowerCase() === topic);
    markets = markets.slice(0, limit);
    return c.json({ ...data, count: markets.length, markets });
  });

  app.get("/api/v1/ecosystem", async (c) => {
    c.header("Cache-Control", "no-store");
    const { data } = await loadMarketData<Record<string, unknown>>("ecosystem.json");
    if (!data) return c.json({ error: "Ecosystem snapshot not synced yet" }, 503);

    const section = (c.req.query("sections") || "all").trim().toLowerCase();
    const map: Record<string, string> = {
      fx: "fx_venezuela",
      latam: "latam_fx_spreads",
      bvc: "bvc_caracas",
      crypto: "crypto_benchmarks",
      signals: "crypto_signals_highlights",
      predictions: "top_predictions",
      ratios: "cross_market_metrics",
    };
    if (section !== "all" && map[section]) {
      return c.json({
        ecosystem: data.ecosystem,
        version: data.version,
        updated_at_utc: data.updated_at_utc,
        [map[section]]: data[map[section]],
      });
    }
    return c.json(data);
  });

  return app;
}

export const app = createApp();
