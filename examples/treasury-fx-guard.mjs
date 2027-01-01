#!/usr/bin/env node
/**
 * Example 1: LatAm Treasury FX Guard
 * Evaluates whether a cross-border USD->LatAm payout should be APPROVED, REVIEWED, or BLOCKED
 * based on official vs. Binance USDT P2P spreads, anomaly scores & auditable evidence.
 *
 * Usage (free live demo for VE & AR):
 *   node examples/treasury-fx-guard.mjs --demo --country VE --usd 10000
 *
 * Usage (full 8-country paid feed via Prepaid API Key):
 *   LATAM_X402_API_KEY=latam_live_xxx node examples/treasury-fx-guard.mjs --country AR --usd 25000
 */

const BASE_URL = (process.env.LATAM_X402_URL || "https://latam-x402.vercel.app").replace(/\/+$/, "");
const API_KEY = (process.env.LATAM_X402_API_KEY || "").trim();

function parseArgs(argv) {
  const out = { demo: false, country: "VE", usd: 10000, maxSpreadPct: 8 };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--demo") out.demo = true;
    else if (arg === "--country" && argv[i + 1]) out.country = argv[++i].toUpperCase();
    else if (arg === "--usd" && argv[i + 1]) out.usd = Number(argv[++i]);
    else if (arg === "--max-spread" && argv[i + 1]) out.maxSpreadPct = Number(argv[++i]);
  }
  return out;
}

async function fetchJson(path) {
  const headers = { Accept: "application/json" };
  if (API_KEY) headers["X-API-Key"] = API_KEY;
  const res = await fetch(`${BASE_URL}${path}`, { headers });
  const body = await res.json().catch(() => ({}));
  if (res.status === 402) {
    throw new Error(
      `HTTP 402 Payment Required on ${path}. Run with --demo (free VE/AR sample), set LATAM_X402_API_KEY, or use an x402 wallet client.`
    );
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} on ${path}: ${JSON.stringify(body)}`);
  }
  return body;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const useDemo = args.demo || !API_KEY;
  const path = useDemo
    ? "/api/demo/latam-fx"
    : `/api/v1/latam-fx?country=${encodeURIComponent(args.country)}`;

  const payload = await fetchJson(path);
  const countries = Array.isArray(payload.countries) ? payload.countries : [];
  const item = countries.find((c) => c.code === args.country);

  if (!item) {
    const available = countries.map((c) => c.code).join(", ");
    throw new Error(
      `Country '${args.country}' not in response (${available}). Free demo covers VE & AR; set LATAM_X402_API_KEY for all 8 countries (VE, AR, CO, BR, MX, CL, PE, BO).`
    );
  }

  const official = Number(item.official_usd);
  const usdtMid = Number(item.usdt_p2p_mid);
  const spread = Number(item.spread_vs_official_pct ?? 0);
  const localAtOfficial = args.usd * official;
  const localAtMarket = args.usd * usdtMid;
  const slippageUsd = Number.isFinite(official) && Number.isFinite(usdtMid) && usdtMid > 0
    ? ((localAtMarket - localAtOfficial) / usdtMid)
    : 0;

  let decision = "APPROVE";
  if (item.anomaly_level === "extreme" || Math.abs(spread) >= args.maxSpreadPct * 1.5) {
    decision = "BLOCK_AND_ESCALATE";
  } else if (item.anomaly_level === "high" || Math.abs(spread) >= args.maxSpreadPct) {
    decision = "MANUAL_REVIEW";
  }

  console.log(
    JSON.stringify(
      {
        mode: useDemo ? "free_demo" : "prepaid_api_key",
        decision,
        payout_usd: args.usd,
        country: `${item.code} (${item.country})`,
        currency: item.currency,
        rates: {
          official_usd: official,
          usdt_p2p_mid: usdtMid,
          spread_vs_official_pct: spread,
          spread_change_24h_pp: item.spread_change_24h_pp ?? null,
        },
        impact: {
          local_at_official: Number(localAtOfficial.toFixed(2)),
          local_at_usdt_market: Number(localAtMarket.toFixed(2)),
          implied_fx_gap_usd: Number(slippageUsd.toFixed(2)),
        },
        anomaly: {
          level: item.anomaly_level,
          score: item.anomaly_score,
          reasons: item.anomaly_reasons,
          confidence: item.confidence,
        },
        evidence: item.evidence,
        updated_at_utc: payload.updated_at_utc,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error("[treasury-fx-guard]", err.message);
  process.exit(1);
});
