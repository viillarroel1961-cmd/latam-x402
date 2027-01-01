#!/usr/bin/env node
/**
 * Example 3: Cross-Market Research Agent (Caracas Stock Exchange + Crypto Liquidity)
 * Combines Caracas Stock Exchange (BVC) equities valued in USD BCV vs. USD P2P
 * with multi-exchange crypto derivatives liquidity & squeeze risk into an LLM-ready briefing.
 *
 * Requires a Prepaid API Key (or adapt fetch with @x402/fetch for pay-per-call USDC):
 *   LATAM_X402_API_KEY=latam_live_xxx node examples/research-bvc-crypto.mjs
 *
 * Free preview check (no key required):
 *   node examples/research-bvc-crypto.mjs --demo
 */

const BASE_URL = (process.env.LATAM_X402_URL || "https://latam-x402.vercel.app").replace(/\/+$/, "");
const API_KEY = (process.env.LATAM_X402_API_KEY || "").trim();
const isDemo = process.argv.includes("--demo") || !API_KEY;

async function fetchJson(path) {
  const headers = { Accept: "application/json" };
  if (API_KEY && !isDemo) headers["X-API-Key"] = API_KEY;
  const res = await fetch(`${BASE_URL}${path}`, { headers });
  const body = await res.json().catch(() => ({}));
  if (res.status === 402) {
    throw new Error(
      `HTTP 402 on ${path}. Set LATAM_X402_API_KEY (or use @x402/fetch with Base/Solana USDC).`
    );
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} on ${path}: ${JSON.stringify(body)}`);
  }
  return body;
}

async function main() {
  if (isDemo) {
    const [bcv, fx] = await Promise.all([
      fetchJson("/api/demo/bcv"),
      fetchJson("/api/demo/latam-fx"),
    ]);
    console.log(
      JSON.stringify(
        {
          mode: "free_demo_preview",
          note: "Set LATAM_X402_API_KEY to fetch full BVC equities (/api/v1/bvc) + Crypto Liquidity (/api/v1/liquidity) + Signals (/api/v1/crypto/signals).",
          updated_at_utc: bcv.updated_at_utc,
          venezuela_fx: bcv.latest,
          latam_sample: (fx.countries || []).map((c) => ({
            code: c.code,
            spread_pct: c.spread_vs_official_pct,
            anomaly: c.anomaly_level,
          })),
        },
        null,
        2
      )
    );
    return;
  }

  const [bvc, liquidity, signals] = await Promise.all([
    fetchJson("/api/v1/bvc?onlyPriced=true"),
    fetchJson("/api/v1/liquidity"),
    fetchJson("/api/v1/crypto/signals"),
  ]);

  const topBvcByTurnover = (bvc.stocks || [])
    .slice()
    .sort((a, b) => (b.turnover_usd_bcv || 0) - (a.turnover_usd_bcv || 0))
    .slice(0, 5)
    .map((s) => ({
      ticker: s.ticker,
      name: s.name,
      price_ves: s.price_ves,
      price_usd_bcv: s.price_usd_bcv,
      price_usd_p2p: s.price_usd_p2p,
      change_pct: s.change_pct,
      turnover_usd_bcv: s.turnover_usd_bcv,
    }));

  const cryptoDerivatives = (liquidity.assets || []).map((a) => ({
    symbol: a.symbol,
    price_usd: a.price_usd,
    open_interest_usd: a.derivatives?.open_interest_usd ?? null,
    funding_rate_pct: a.derivatives?.funding_rate_pct ?? null,
    long_short_ratio: a.derivatives?.long_short_ratio ?? null,
    squeeze_risk: a.signal?.squeeze_risk ?? null,
  }));

  const topSignals = (signals.signals || []).slice(0, 5).map((s) => ({
    symbol: s.symbol,
    price_usd: s.price_usd,
    trend: s.trend,
    rsi_4h: s.rsi_4h ?? s.rsi14_4h ?? null,
    rsi_1d: s.rsi_1d ?? s.rsi14_1d ?? null,
  }));

  console.log(
    JSON.stringify(
      {
        mode: "prepaid_api_key",
        updated_at_utc: bvc.updated_at_utc,
        bvc_summary: {
          fx_reference: bvc.fx_reference,
          turnover_usd_bcv: bvc.market_summary?.turnover_usd_bcv ?? null,
          turnover_usd_p2p: bvc.market_summary?.turnover_usd_p2p ?? null,
          top_5_by_turnover: topBvcByTurnover,
        },
        crypto_liquidity_context: liquidity.market_context,
        crypto_derivatives: cryptoDerivatives,
        crypto_signals_top5: topSignals,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error("[research-bvc-crypto]", err.message);
  process.exit(1);
});
