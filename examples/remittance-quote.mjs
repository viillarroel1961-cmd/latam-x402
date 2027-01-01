#!/usr/bin/env node
/**
 * Example 2: LatAm Remittance & Pricing Quote
 * Computes auditable USD -> local currency remittance quotes comparing official FX vs. Binance USDT P2P,
 * showing recipient delta and provenance timestamps.
 *
 * Usage (free live demo for VE & AR):
 *   node examples/remittance-quote.mjs --demo --usd 500
 *
 * Usage (all 8 LatAm countries via Prepaid API Key):
 *   LATAM_X402_API_KEY=latam_live_xxx node examples/remittance-quote.mjs --usd 500 --fee-pct 1.5
 */

const BASE_URL = (process.env.LATAM_X402_URL || "https://latam-x402.vercel.app").replace(/\/+$/, "");
const API_KEY = (process.env.LATAM_X402_API_KEY || "").trim();

function parseArgs(argv) {
  const out = { demo: false, usd: 500, feePct: 1.0, country: "" };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--demo") out.demo = true;
    else if (arg === "--usd" && argv[i + 1]) out.usd = Number(argv[++i]);
    else if (arg === "--fee-pct" && argv[i + 1]) out.feePct = Number(argv[++i]);
    else if (arg === "--country" && argv[i + 1]) out.country = argv[++i].toUpperCase();
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const useDemo = args.demo || !API_KEY;
  const path = useDemo
    ? "/api/demo/latam-fx"
    : args.country
      ? `/api/v1/latam-fx?country=${encodeURIComponent(args.country)}`
      : "/api/v1/latam-fx";

  const headers = { Accept: "application/json" };
  if (API_KEY && !useDemo) headers["X-API-Key"] = API_KEY;

  const res = await fetch(`${BASE_URL}${path}`, { headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} on ${path}: ${JSON.stringify(data)}`);
  }

  const netUsd = args.usd * (1 - args.feePct / 100);
  const countries = Array.isArray(data.countries) ? data.countries : [];

  const quotes = countries.map((c) => {
    const official = Number(c.official_usd);
    const market = Number(c.usdt_p2p_mid);
    const receiveOfficial = Number.isFinite(official) ? netUsd * official : null;
    const receiveMarket = Number.isFinite(market) ? netUsd * market : null;
    const extraLocal =
      receiveOfficial !== null && receiveMarket !== null ? receiveMarket - receiveOfficial : null;

    return {
      country: `${c.code} (${c.country})`,
      currency: c.currency,
      send_usd: args.usd,
      fee_pct: args.feePct,
      net_usd: Number(netUsd.toFixed(2)),
      official_rate: official,
      usdt_p2p_rate: market,
      spread_pct: c.spread_vs_official_pct,
      recipient_at_official: receiveOfficial !== null ? Number(receiveOfficial.toFixed(2)) : null,
      recipient_at_usdt_p2p: receiveMarket !== null ? Number(receiveMarket.toFixed(2)) : null,
      extra_local_via_p2p: extraLocal !== null ? Number(extraLocal.toFixed(2)) : null,
      anomaly_level: c.anomaly_level,
      sources: c.evidence
        ? `${c.evidence.official_source} vs ${c.evidence.usdt_source}`
        : (data.sources || []).join(", "),
    };
  });

  console.log(
    JSON.stringify(
      {
        mode: useDemo ? "free_demo (VE & AR)" : "prepaid_api_key (full 8 countries)",
        updated_at_utc: data.updated_at_utc,
        quotes,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error("[remittance-quote]", err.message);
  process.exit(1);
});
