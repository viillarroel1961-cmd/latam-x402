import type { X402RuntimeConfig } from "./openapi.js";

export interface LandingCountryPreview {
  code: string;
  country: string;
  currency: string;
  official_usd: number | null;
  usdt_p2p_mid: number | null;
  spread_vs_official_pct: number | null;
  spread_change_24h_pp?: number | null;
  anomaly_level?: string;
  anomaly_score?: number | null;
  confidence?: string;
  evidence?: {
    observed_at_utc?: string;
    official_source?: string;
    usdt_source?: string;
  };
}

export interface LandingBvcStockPreview {
  ticker: string;
  name: string;
  price_ves: number | null;
  price_usd_bcv: number | null;
  price_usd_p2p: number | null;
  change_pct: number | null;
  turnover_usd_bcv?: number | null;
}

export interface LandingBvcPreview {
  catalog_total: number;
  live_quotes: number;
  usd_bcv: number | null;
  usdt_p2p_mid: number | null;
  turnover_usd_bcv: number | null;
  sample_stocks: LandingBvcStockPreview[];
}

export interface LandingLiquidityPreview {
  tracked_open_interest_usd: number | null;
  tracked_volume_24h_usd: number | null;
  fear_greed_index: number | null;
  global_long_ratio: number | null;
  global_short_ratio: number | null;
  btc_dominance_pct: number | null;
  assets_count: number;
}

const PUBLIC_SAMPLE_CODES = new Set(["VE", "AR"]);

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeJsonForScript(obj: unknown): string {
  return JSON.stringify(obj)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function fmtNum(n: number | null | undefined, dec = 2): string {
  if (typeof n !== "number" || !Number.isFinite(n)) return "—";
  return n.toLocaleString("en-US", {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  });
}

function fmtCompactUsd(n: number | null | undefined): string {
  if (typeof n !== "number" || !Number.isFinite(n)) return "—";
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

function badgeClass(level?: string): string {
  switch (level) {
    case "extreme":
      return "pill-extreme";
    case "high":
      return "pill-high";
    case "elevated":
      return "pill-elevated";
    default:
      return "pill-normal";
  }
}

export function renderLandingHtml(opts: {
  origin: string;
  cfg: X402RuntimeConfig;
  nonce: string;
  updatedAtUtc: string | null;
  countries: LandingCountryPreview[];
  bvcPreview?: LandingBvcPreview | null;
  liquidityPreview?: LandingLiquidityPreview | null;
}): string {
  const { origin, cfg, nonce, updatedAtUtc, countries, bvcPreview, liquidityPreview } = opts;

  // Enforce paywall in public HTML: expose full live figures only for VE & AR public demo countries;
  // for the remaining 6 countries expose status/anomaly level only.
  const publicSamples = countries.filter((c) => PUBLIC_SAMPLE_CODES.has(c.code));
  const alertCount = countries.filter(
    (c) => c.anomaly_level && c.anomaly_level !== "normal"
  ).length;
  const highestSample =
    publicSamples
      .slice()
      .sort(
        (a, b) =>
          Math.abs(b.spread_vs_official_pct ?? 0) - Math.abs(a.spread_vs_official_pct ?? 0)
      )[0] || null;

  const clientSafeState = {
    origin,
    updatedAtUtc,
    samples: publicSamples.map((c) => ({
      code: c.code,
      country: c.country,
      currency: c.currency,
      official_usd: c.official_usd,
      usdt_p2p_mid: c.usdt_p2p_mid,
      spread_vs_official_pct: c.spread_vs_official_pct,
      spread_change_24h_pp: c.spread_change_24h_pp ?? null,
      anomaly_level: c.anomaly_level || "normal",
      anomaly_score: c.anomaly_score ?? 0,
      confidence: c.confidence || "high",
      official_source: c.evidence?.official_source || "official central bank / API",
      usdt_source: c.evidence?.usdt_source || "binance-p2p",
    })),
  };

  const radarCardsHtml = countries
    .map((c) => {
      const isPublic = PUBLIC_SAMPLE_CODES.has(c.code);
      const lvl = c.anomaly_level || "normal";
      const score = Math.max(0, Math.min(100, Number(c.anomaly_score ?? 0)));
      const spreadTxt =
        isPublic && typeof c.spread_vs_official_pct === "number"
          ? `${c.spread_vs_official_pct >= 0 ? "+" : ""}${c.spread_vs_official_pct.toFixed(2)}%`
          : null;

      return `<div class="radar-card ${isPublic ? "radar-live" : "radar-locked"}">
        <div class="radar-top">
          <div>
            <span class="code">${escapeHtml(c.code)}</span>
            <span class="country-name">${escapeHtml(c.country)}</span>
            <span class="ccy">${escapeHtml(c.currency)}</span>
          </div>
          <span class="pill ${badgeClass(lvl)}">${escapeHtml(lvl)}</span>
        </div>
        ${
          isPublic
            ? `<div class="radar-metrics">
                <div><span class="lbl" data-i18n="lbl_official">Oficial</span><strong class="mono">${fmtNum(c.official_usd, c.official_usd && c.official_usd < 20 ? 4 : 2)}</strong></div>
                <div><span class="lbl">USDT P2P</span><strong class="mono">${fmtNum(c.usdt_p2p_mid, c.usdt_p2p_mid && c.usdt_p2p_mid < 20 ? 4 : 2)}</strong></div>
                <div><span class="lbl" data-i18n="lbl_spread">Brecha</span><strong class="mono spread-hi">${escapeHtml(spreadTxt || "—")}</strong></div>
              </div>`
            : `<div class="radar-lock-box">
                <span class="lock-tag" data-i18n="locked_badge">API Key / x402</span>
                <span class="muted small" data-i18n="locked_desc">Tasa oficial, USDT P2P e historial 30d disponibles en /api/v1/latam-fx</span>
              </div>`
        }
        <div class="score-row">
          <span class="muted small">Score ${score}/100</span>
          <div class="mini-track"><div class="mini-fill ${badgeClass(lvl)}" data-w="${score}"></div></div>
        </div>
      </div>`;
    })
    .join("");

  const bvcRowsHtml = (bvcPreview?.sample_stocks || [])
    .slice(0, 2)
    .map((s) => {
      const chg = typeof s.change_pct === "number" ? s.change_pct : 0;
      const chgClass = chg > 0 ? "txt-ok" : chg < 0 ? "txt-err" : "muted";
      return `<tr>
        <td><strong>${escapeHtml(s.ticker)}</strong><div class="muted small">${escapeHtml(s.name)}</div></td>
        <td class="mono num">${fmtNum(s.price_ves, 2)}</td>
        <td class="mono num">$${fmtNum(s.price_usd_bcv, 4)}</td>
        <td class="mono num">$${fmtNum(s.price_usd_p2p, 4)}</td>
        <td class="mono num ${chgClass}">${chg >= 0 ? "+" : ""}${chg.toFixed(2)}%</td>
      </tr>`;
    })
    .join("");

  const longPct =
    typeof liquidityPreview?.global_long_ratio === "number"
      ? Math.round(liquidityPreview.global_long_ratio * 100)
      : 50;
  const shortPct = 100 - longPct;
  const fng = liquidityPreview?.fear_greed_index ?? null;

  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        "latam-x402": {
          url: `${origin}/api/mcp`,
          headers: {
            "X-API-Key": "OPTIONAL_PREPAID_API_KEY",
          },
        },
      },
    },
    null,
    2
  );

  const paidRows = [
    ["GET /api/v1/latam-fx", cfg.prices.latamFx, "8 países LatAm: oficial vs paralelo vs USDT P2P + evidencia + historial 30d", "8 LatAm countries: official vs parallel vs USDT P2P + evidence + 30d history"],
    ["GET /api/v1/latam-fx/anomalies", cfg.prices.latamFxAnomalies, "Radar ordenado de anomalías cambiarias, score 0–100 y saltos 24h", "Ranked LatAm FX spread anomalies, 0–100 severity scores & 24h jumps"],
    ["GET /api/v1/bcv", cfg.prices.bcv, "Venezuela BCV USD/EUR + Binance USDT P2P + historial diario (?days=30)", "Venezuela BCV USD/EUR + Binance USDT P2P + rolling history (?days=30)"],
    ["GET /api/v1/bvc", cfg.prices.bvc, "Bolsa de Caracas (38 emisores) valuados en VES, USD BCV y USD P2P", "Caracas Stock Exchange (38 issuers) valued in VES, USD BCV & USD P2P"],
    ["GET /api/v1/bvc/{ticker}", cfg.prices.bvc, "Cotización individual BVC (BVCC, BNC, BPV, RST, MVZ.A...)", "Single BVC equity quote (BVCC, BNC, BPV, RST, MVZ.A...)"],
    ["GET /api/v1/liquidity", cfg.prices.liquidity, "Liquidez cripto multi-exchange: OI, funding, L/S y clusters de liquidación", "Multi-exchange crypto liquidity: OI, funding, L/S & liquidation clusters"],
    ["GET /api/v1/crypto/signals", cfg.prices.cryptoSignals, "Señales técnicas precalculadas: RSI 4h/1d, EMA 20/50/200, ATR%, S/R", "Pre-computed technicals: RSI 4h/1d, EMA 20/50/200, ATR%, S/R"],
    ["GET /api/v1/crypto", cfg.prices.crypto, "Precios spot 24h, volumen USD y funding perpetuo (12 activos)", "24h spot prices, USD volume & perpetual funding (12 assets)"],
    ["GET /api/v1/predictions", cfg.prices.predictions, "Top 40 mercados líquidos de Polymarket con probabilidades en vivo", "Top 40 liquid Polymarket prediction markets with live odds"],
    ["GET /api/v1/ecosystem", cfg.prices.ecosystem, "Snapshot unificado cross-market + ratios LatAm en 1 sola llamada", "Unified cross-market snapshot + LatAm ratios in 1 call"],
  ]
    .map(
      ([ep, price, descEs, descEn]) => `<tr>
        <td class="mono">${escapeHtml(ep)}</td>
        <td class="mono num"><strong>${escapeHtml(price)}</strong></td>
        <td class="muted" data-es="${escapeHtml(descEs)}" data-en="${escapeHtml(descEn)}">${escapeHtml(descEs)}</td>
      </tr>`
    )
    .join("");

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>latam-x402 — LatAm FX Evidence, BVC &amp; Crypto Liquidity API</title>
  <meta name="description" content="Auditable LatAm FX spreads (official vs parallel vs Binance USDT P2P across 8 countries), Caracas Stock Exchange in USD, and multi-exchange Crypto Liquidity via x402 USDC, Prepaid API Key, or Remote MCP." />
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <style nonce="${escapeHtml(nonce)}">
    :root {
      --bg:#070d19;
      --bg2:#0b1324;
      --card:#0f192d;
      --card2:#132038;
      --border:#1e2e4a;
      --border-hi:#2c446b;
      --text:#e6eefb;
      --muted:#91a4c4;
      --accent:#38bdf8;
      --accent2:#2563eb;
      --ok:#22c55e;
      --warn:#f59e0b;
      --err:#ef4444;
    }
    * { box-sizing:border-box; }
    html { scroll-behavior:smooth; }
    body {
      margin:0;
      font-family:system-ui,-apple-system,Segoe UI,Roboto,Ubuntu,sans-serif;
      background:radial-gradient(1200px 600px at 80% -10%, rgba(37,99,235,0.18), transparent 60%), var(--bg);
      color:var(--text);
      line-height:1.55;
    }
    a { color:var(--accent); text-decoration:none; }
    a:hover { text-decoration:underline; }
    .mono { font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; }
    .muted { color:var(--muted); }
    .small { font-size:12.5px; }
    .num { text-align:right; }
    .txt-ok { color:var(--ok); }
    .txt-warn { color:var(--warn); }
    .txt-err { color:var(--err); }

    /* Navbar */
    .nav-wrap {
      position:sticky;
      top:0;
      z-index:50;
      background:rgba(7,13,25,0.88);
      backdrop-filter:blur(10px);
      border-bottom:1px solid var(--border);
    }
    .nav {
      max-width:1140px;
      margin:0 auto;
      padding:12px 20px;
      display:flex;
      align-items:center;
      justify-content:space-between;
      gap:14px;
      flex-wrap:wrap;
    }
    .brand { display:flex; align-items:center; gap:10px; font-weight:700; font-size:1.05rem; color:var(--text); }
    .brand-dot { width:10px; height:10px; border-radius:999px; background:var(--ok); box-shadow:0 0 10px var(--ok); display:inline-block; }
    .nav-links { display:flex; gap:16px; align-items:center; flex-wrap:wrap; font-size:13.5px; }
    .nav-links a { color:var(--muted); font-weight:500; }
    .nav-links a:hover { color:var(--text); text-decoration:none; }
    .lang-toggle {
      display:inline-flex;
      border:1px solid var(--border-hi);
      border-radius:8px;
      overflow:hidden;
      background:var(--card);
    }
    .lang-btn {
      border:0;
      background:transparent;
      color:var(--muted);
      padding:5px 10px;
      font-size:12px;
      font-weight:700;
      cursor:pointer;
    }
    .lang-btn.active { background:var(--accent2); color:#fff; }

    /* Layout */
    .wrap { max-width:1140px; margin:0 auto; padding:28px 20px 64px; }
    section { margin-top:34px; }
    .section-head { display:flex; justify-content:space-between; align-items:flex-end; gap:12px; flex-wrap:wrap; margin-bottom:14px; }
    h1 { margin:0; font-size:clamp(1.75rem, 3.3vw, 2.55rem); line-height:1.15; letter-spacing:-0.025em; }
    h2 { margin:0; font-size:1.3rem; letter-spacing:-0.015em; }
    h3 { margin:0 0 8px; font-size:1.02rem; }

    /* Buttons & Badges */
    .btn-row { display:flex; gap:10px; flex-wrap:wrap; align-items:center; }
    .btn {
      display:inline-flex;
      align-items:center;
      justify-content:center;
      gap:6px;
      padding:9px 15px;
      border-radius:9px;
      border:1px solid var(--border-hi);
      background:var(--card2);
      color:var(--text);
      font-size:13.5px;
      font-weight:600;
      cursor:pointer;
      text-decoration:none;
      transition:border-color .15s, transform .1s;
    }
    .btn:hover { border-color:var(--accent); text-decoration:none; }
    .btn:active { transform:translateY(1px); }
    .btn.primary { background:linear-gradient(135deg, var(--accent2), #1d4ed8); border-color:var(--accent); color:#fff; }
    .btn.sm { padding:6px 11px; font-size:12.5px; }
    .btn.active-chip { border-color:var(--accent); background:rgba(56,189,248,0.16); color:#fff; }
    .badges { display:flex; gap:8px; flex-wrap:wrap; margin-bottom:14px; }
    .badge {
      font-size:12px;
      padding:4px 10px;
      border-radius:999px;
      border:1px solid var(--border-hi);
      background:rgba(19,32,56,0.9);
      color:var(--muted);
    }
    .badge.ok { border-color:rgba(34,197,94,0.45); color:#86efac; }
    .pill {
      display:inline-block;
      padding:2px 9px;
      border-radius:999px;
      font-size:11px;
      font-weight:700;
      text-transform:uppercase;
      letter-spacing:0.03em;
    }
    .pill-normal { background:rgba(34,197,94,0.14); color:#4ade80; border:1px solid rgba(34,197,94,0.35); }
    .pill-elevated { background:rgba(245,158,11,0.15); color:#fbbf24; border:1px solid rgba(245,158,11,0.4); }
    .pill-high { background:rgba(249,115,22,0.16); color:#fb923c; border:1px solid rgba(249,115,22,0.45); }
    .pill-extreme { background:rgba(239,68,68,0.16); color:#f87171; border:1px solid rgba(239,68,68,0.45); }

    /* Hero */
    .hero {
      display:grid;
      grid-template-columns:1.35fr 0.95fr;
      gap:22px;
      align-items:stretch;
      margin-top:8px;
    }
    @media (max-width:880px) { .hero { grid-template-columns:1fr; } }
    .hero-copy { display:flex; flex-direction:column; justify-content:center; }
    .hero-sub { color:var(--muted); font-size:1rem; margin:14px 0 20px; max-width:60ch; }
    .kpi-grid { display:grid; grid-template-columns:1fr 1fr; gap:12px; }
    .kpi {
      background:var(--card);
      border:1px solid var(--border);
      border-radius:12px;
      padding:16px;
      display:flex;
      flex-direction:column;
      justify-content:space-between;
    }
    .kpi.span2 { grid-column:span 2; }
    .kpi-val { font-size:1.65rem; font-weight:800; margin:4px 0; letter-spacing:-0.02em; }

    /* Cards & Grids */
    .card {
      background:var(--card);
      border:1px solid var(--border);
      border-radius:14px;
      padding:20px;
    }
    .grid-2 { display:grid; grid-template-columns:repeat(auto-fit, minmax(320px, 1fr)); gap:16px; }
    .grid-3 { display:grid; grid-template-columns:repeat(auto-fit, minmax(270px, 1fr)); gap:16px; }

    /* Simulator */
    .sim-grid { display:grid; grid-template-columns:1fr 1.25fr; gap:18px; align-items:stretch; }
    @media (max-width:840px) { .sim-grid { grid-template-columns:1fr; } }
    .field { margin-bottom:14px; }
    .field label { display:block; font-size:12.5px; color:var(--muted); margin-bottom:6px; font-weight:600; }
    .input {
      width:100%;
      padding:10px 12px;
      border-radius:9px;
      border:1px solid var(--border-hi);
      background:var(--bg2);
      color:var(--text);
      font-size:14px;
    }
    .input:focus { outline:none; border-color:var(--accent); }
    .sim-result {
      background:var(--bg2);
      border:1px solid var(--border-hi);
      border-radius:12px;
      padding:18px;
      display:flex;
      flex-direction:column;
      gap:14px;
    }
    .decision-banner {
      display:flex;
      justify-content:space-between;
      align-items:center;
      gap:10px;
      flex-wrap:wrap;
      padding:12px 14px;
      border-radius:10px;
      border:1px solid var(--border-hi);
      background:var(--card);
    }
    .bar-block { display:flex; flex-direction:column; gap:10px; }
    .bar-row-top { display:flex; justify-content:space-between; font-size:13px; margin-bottom:4px; }
    .bar-track { height:12px; background:#091120; border-radius:999px; overflow:hidden; border:1px solid var(--border); }
    .bar-fill-off { height:100%; background:linear-gradient(90deg, #3b82f6, #38bdf8); border-radius:999px; transition:width .25s; }
    .bar-fill-p2p { height:100%; background:linear-gradient(90deg, #f59e0b, #ef4444); border-radius:999px; transition:width .25s; }
    .gap-box {
      display:flex;
      justify-content:space-between;
      align-items:center;
      flex-wrap:wrap;
      gap:10px;
      padding:12px 14px;
      border-radius:10px;
      background:rgba(239,68,68,0.09);
      border:1px solid rgba(239,68,68,0.3);
    }

    /* Radar 8 countries */
    .radar-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(235px, 1fr)); gap:12px; }
    .radar-card {
      background:var(--bg2);
      border:1px solid var(--border);
      border-radius:12px;
      padding:14px;
      display:flex;
      flex-direction:column;
      gap:10px;
    }
    .radar-live { border-color:rgba(56,189,248,0.45); background:linear-gradient(180deg, rgba(56,189,248,0.06), var(--bg2)); }
    .radar-top { display:flex; justify-content:space-between; align-items:center; gap:6px; }
    .code { font-weight:800; font-size:15px; margin-right:6px; }
    .country-name { font-size:13px; color:var(--text); margin-right:5px; }
    .ccy { font-size:11.5px; color:var(--muted); font-family:ui-monospace,monospace; }
    .radar-metrics { display:grid; grid-template-columns:repeat(3, 1fr); gap:6px; }
    .radar-metrics .lbl { display:block; font-size:11px; color:var(--muted); }
    .radar-metrics strong { font-size:13px; }
    .spread-hi { color:#fbbf24; }
    .radar-lock-box {
      padding:8px 10px;
      border-radius:8px;
      border:1px dashed var(--border-hi);
      background:rgba(15,25,45,0.7);
      display:flex;
      flex-direction:column;
      gap:4px;
    }
    .lock-tag { font-size:11px; font-weight:700; color:var(--accent); text-transform:uppercase; }
    .score-row { display:flex; align-items:center; gap:8px; }
    .mini-track { flex:1; height:6px; background:#091120; border-radius:999px; overflow:hidden; }
    .mini-fill { height:100%; border-radius:999px; }
    .mini-fill.pill-normal { background:var(--ok); }
    .mini-fill.pill-elevated { background:var(--warn); }
    .mini-fill.pill-high { background:#f97316; }
    .mini-fill.pill-extreme { background:var(--err); }

    /* Tables & Ratio Bar */
    table { width:100%; border-collapse:collapse; font-size:13.5px; }
    th, td { padding:9px 10px; border-bottom:1px solid var(--border); text-align:left; vertical-align:middle; }
    th { color:var(--muted); font-weight:600; font-size:11.5px; text-transform:uppercase; letter-spacing:0.04em; }
    .ratio-bar { display:flex; height:14px; border-radius:999px; overflow:hidden; border:1px solid var(--border); margin:8px 0; }
    .ratio-long { background:linear-gradient(90deg, #16a34a, #22c55e); }
    .ratio-short { background:linear-gradient(90deg, #dc2626, #ef4444); }

    /* Pricing Plans */
    .plan {
      background:var(--card);
      border:1px solid var(--border);
      border-radius:14px;
      padding:20px;
      display:flex;
      flex-direction:column;
      justify-content:space-between;
      gap:14px;
    }
    .plan.featured {
      border-color:var(--accent);
      background:linear-gradient(180deg, rgba(37,99,235,0.14), var(--card));
    }
    .plan-price { font-size:1.65rem; font-weight:800; margin:6px 0; }
    .plan ul { margin:0; padding-left:18px; color:var(--muted); font-size:13.5px; display:flex; flex-direction:column; gap:6px; }

    /* Code & Console */
    pre {
      background:#050a14;
      border:1px solid var(--border);
      border-radius:10px;
      padding:14px;
      overflow-x:auto;
      font-size:12.5px;
      line-height:1.45;
      color:#cfe4ff;
      margin:10px 0 0;
    }
    #demo-out { max-height:360px; overflow:auto; }
    .copy-msg { font-size:12px; color:var(--ok); margin-left:8px; }
    .key-bar { display:flex; gap:8px; flex-wrap:wrap; margin-top:12px; padding-top:12px; border-top:1px solid var(--border); }
    .key-bar .input { flex:1; min-width:220px; }

    /* Security cards */
    .sec-item {
      background:var(--bg2);
      border:1px solid var(--border);
      border-radius:12px;
      padding:15px;
    }
    .sec-tag { font-size:11px; font-weight:700; color:#86efac; text-transform:uppercase; letter-spacing:0.05em; }

    footer {
      margin-top:44px;
      padding-top:18px;
      border-top:1px solid var(--border);
      font-size:12.5px;
      color:var(--muted);
      display:flex;
      flex-wrap:wrap;
      justify-content:space-between;
      gap:12px;
    }
    .hide { display:none !important; }
    .mt-0 { margin-top:0; }
    .mt-4 { margin-top:4px; }
    .mt-6 { margin-top:6px; }
    .mt-8 { margin-top:8px; }
    .mt-10 { margin-top:10px; }
    .mt-12 { margin-top:12px; }
    .mt-16 { margin-top:16px; }
    .mb-0 { margin-bottom:0; }
    .mb-10 { margin-bottom:10px; }
    .mb-12 { margin-bottom:12px; }
    .mb-16 { margin-bottom:16px; }
    .m-0 { margin:0; }
    .p-12 { padding:12px; }
    .ox-auto { overflow-x:auto; }
    .ta-right { text-align:right; }
    .fs-110 { font-size:1.1rem; }
    .fs-125 { font-size:1.25rem; }
    .fs-130 { font-size:1.3rem; }
    .sub-tight { margin:4px 0 0; }
    .note-top { margin:8px 0 0; }
    .note-10 { margin:10px 0 0; }
    .note-12 { margin:12px 0 0; }
  </style>
</head>
<body>
  <div class="nav-wrap">
    <nav class="nav" aria-label="Primary">
      <a class="brand" href="#">
        <span class="brand-dot" aria-hidden="true"></span>
        <span>latam-x402</span>
        <span class="badge">v1.7.0</span>
      </a>
      <div class="nav-links">
        <a href="#simulator" data-i18n="nav_sim">Simulador</a>
        <a href="#previews" data-i18n="nav_prev">Ejemplos Visuales</a>
        <a href="#pricing" data-i18n="nav_price">Servicios y Planes</a>
        <a href="#console" data-i18n="nav_api">API &amp; MCP</a>
        <a href="#security" data-i18n="nav_sec">Seguridad</a>
        <div class="lang-toggle" role="group" aria-label="Language">
          <button type="button" class="lang-btn active" id="btn-lang-es">ES</button>
          <button type="button" class="lang-btn" id="btn-lang-en">EN</button>
        </div>
      </div>
    </nav>
  </div>

  <main class="wrap">
    <!-- HERO -->
    <header class="hero">
      <div class="hero-copy">
        <div class="badges">
          <span class="badge ok">● Live · ${cfg.solanaPayTo ? "Base + Solana Mainnet" : escapeHtml(cfg.network)}</span>
          <span class="badge">x402 v2 · Prepaid API Key · Remote MCP</span>
          <span class="badge">Sync: ${escapeHtml(updatedAtUtc || "live")}</span>
        </div>
        <h1 data-i18n="hero_title">Inteligencia cambiaria y de mercados LatAm lista para apps fintech y agentes de IA</h1>
        <p class="hero-sub" data-i18n="hero_sub">
          Tasa oficial vs. paralelo vs. Binance USDT P2P en 8 países de Latinoamérica con radar de anomalías y evidencia auditable, Bolsa de Valores de Caracas en USD y liquidez cripto multi-exchange. Sin scrapers rotos.
        </p>
        <div class="btn-row">
          <a class="btn primary" href="#simulator" data-i18n="cta_sim">Probar Simulador en Vivo</a>
          <a class="btn" href="#pricing" data-i18n="cta_key">Solicitar API Key Trial</a>
          <a class="btn" href="/openapi.json">OpenAPI 3.1</a>
          <a class="btn" href="/?format=json">JSON</a>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi span2">
          <div class="radar-top">
            <span class="muted small" data-i18n="kpi_top_spread">Mayor brecha LatAm detectada hoy</span>
            <span class="pill ${badgeClass(highestSample?.anomaly_level)}">${escapeHtml(highestSample?.anomaly_level || "live")}</span>
          </div>
          <div class="kpi-val mono">
            ${
              highestSample && typeof highestSample.spread_vs_official_pct === "number"
                ? `${escapeHtml(highestSample.code)} ${highestSample.spread_vs_official_pct >= 0 ? "+" : ""}${highestSample.spread_vs_official_pct.toFixed(2)}%`
                : "VE / AR Live"
            }
          </div>
          <div class="muted small" data-i18n="kpi_top_note">Diferencia real entre tipo de cambio oficial y mediana Binance USDT P2P</div>
        </div>
        <div class="kpi">
          <span class="muted small" data-i18n="kpi_countries">Países LatAm</span>
          <div class="kpi-val mono">${countries.length || 8}</div>
          <div class="muted small"><span class="txt-warn">${alertCount}</span> <span data-i18n="kpi_alerts">alertas activas hoy</span></div>
        </div>
        <div class="kpi">
          <span class="muted small" data-i18n="kpi_bvc">Emisores BVC / Feeds</span>
          <div class="kpi-val mono">${bvcPreview?.catalog_total || 38} / 8</div>
          <div class="muted small" data-i18n="kpi_sync">Actualización automática cada 2h</div>
        </div>
      </div>
    </header>

    <!-- 1. INTERACTIVE VISUAL SIMULATOR -->
    <section id="simulator">
      <div class="section-head">
        <div>
          <h2 data-i18n="sim_title">1. Simulador Visual en Vivo — Treasury Guard &amp; Remesas</h2>
          <p class="muted small sub-tight" data-i18n="sim_sub">Calcula en tiempo real el impacto cambiario usando los datos públicos en vivo de Venezuela (VE) y Argentina (AR).</p>
        </div>
        <span class="badge ok" data-i18n="sim_live_tag">Datos reales del servidor</span>
      </div>

      <div class="card sim-grid">
        <div>
          <div class="field">
            <label data-i18n="sim_country_lbl">País (muestra gratuita en vivo)</label>
            <div class="btn-row" id="sim-country-btns">
              <button type="button" class="btn sm active-chip" data-country="VE">VE · Venezuela (VES)</button>
              <button type="button" class="btn sm" data-country="AR">AR · Argentina (ARS)</button>
            </div>
            <p class="muted small note-top" data-i18n="sim_other_countries">CO, BR, MX, CL, PE y BO disponibles con Prepaid API Key o x402.</p>
          </div>

          <div class="field">
            <label for="sim-usd" data-i18n="sim_amount_lbl">Monto de la operación (USD)</label>
            <input id="sim-usd" class="input mono" type="number" min="10" max="10000000" step="100" value="10000" />
            <div class="btn-row mt-8" id="sim-presets">
              <button type="button" class="btn sm" data-usd="500">$500</button>
              <button type="button" class="btn sm" data-usd="2500">$2,500</button>
              <button type="button" class="btn sm active-chip" data-usd="10000">$10,000</button>
              <button type="button" class="btn sm" data-usd="50000">$50,000</button>
            </div>
          </div>

          <div class="field mb-0">
            <label for="sim-threshold" data-i18n="sim_thresh_lbl">Umbral máximo de brecha para aprobación automática (%)</label>
            <input id="sim-threshold" class="input mono" type="number" min="1" max="50" step="0.5" value="8" />
          </div>
        </div>

        <div class="sim-result" aria-live="polite">
          <div class="decision-banner">
            <div>
              <div class="muted small" data-i18n="sim_decision_lbl">Decisión sugerida (Treasury FX Guard)</div>
              <strong id="sim-decision" class="mono fs-110">—</strong>
            </div>
            <span id="sim-pill" class="pill pill-normal">LIVE</span>
          </div>

          <div class="bar-block">
            <div>
              <div class="bar-row-top">
                <span class="muted" data-i18n="sim_at_official">Equivalente a tasa oficial</span>
                <strong id="sim-off-val" class="mono">—</strong>
              </div>
              <div class="bar-track"><div id="sim-bar-off" class="bar-fill-off"></div></div>
            </div>
            <div>
              <div class="bar-row-top">
                <span class="muted" data-i18n="sim_at_p2p">Equivalente a Binance USDT P2P</span>
                <strong id="sim-p2p-val" class="mono">—</strong>
              </div>
              <div class="bar-track"><div id="sim-bar-p2p" class="bar-fill-p2p"></div></div>
            </div>
          </div>

          <div class="gap-box">
            <div>
              <div class="muted small" data-i18n="sim_gap_lbl">Desviación implícita / riesgo cambiario</div>
              <strong id="sim-gap-usd" class="mono fs-125">—</strong>
            </div>
            <div class="ta-right">
              <div class="muted small" data-i18n="lbl_spread">Brecha</div>
              <strong id="sim-spread-pct" class="mono">—</strong>
            </div>
          </div>

          <div class="muted small mono" id="sim-evidence">—</div>
        </div>
      </div>
    </section>

    <!-- 2. VISUAL PREVIEWS OF PAID FEEDS -->
    <section id="previews">
      <div class="section-head">
        <div>
          <h2 data-i18n="prev_title">2. Ejemplos Visuales de lo que Obtienes en la API</h2>
          <p class="muted small sub-tight" data-i18n="prev_sub">Vista previa real de nuestros 3 pilares de datos (muestras públicas + métricas agregadas).</p>
        </div>
      </div>

      <!-- Pillar A: 8-Country Radar -->
      <div class="card mb-16">
        <div class="section-head mb-12">
          <div>
            <h3 data-i18n="pillar_fx">A. Radar de Anomalías LatAm FX (8 países)</h3>
            <p class="muted small m-0" data-i18n="pillar_fx_sub">VE y AR visibles gratis en vivo. Desbloquea CO, BR, MX, CL, PE, BO + historial de 30 días en /api/v1/latam-fx.</p>
          </div>
          <span class="badge mono">GET /api/v1/latam-fx · ${escapeHtml(cfg.prices.latamFx)}</span>
        </div>
        <div class="radar-grid">${radarCardsHtml}</div>
      </div>

      <!-- Pillar B & C: BVC + Crypto Liquidity -->
      <div class="grid-2">
        <div class="card">
          <div class="section-head mb-10">
            <div>
              <h3 data-i18n="pillar_bvc">B. Bolsa de Valores de Caracas (BVC) en USD</h3>
              <p class="muted small m-0" data-i18n="pillar_bvc_sub">Valuación cruzada en VES, USD BCV y USD P2P (muestra de 2 de ${bvcPreview?.catalog_total || 38} emisores).</p>
            </div>
            <span class="badge mono">${escapeHtml(cfg.prices.bvc)}</span>
          </div>
          <div class="badges mb-10">
            <span class="badge">Live quotes: ${bvcPreview?.live_quotes ?? "—"}/${bvcPreview?.catalog_total ?? 38}</span>
            <span class="badge">Vol. BCV: ${escapeHtml(fmtCompactUsd(bvcPreview?.turnover_usd_bcv))}</span>
          </div>
          <div class="ox-auto">
            <table>
              <thead>
                <tr>
                  <th>Ticker</th>
                  <th class="num">VES</th>
                  <th class="num">USD BCV</th>
                  <th class="num">USD P2P</th>
                  <th class="num">24h</th>
                </tr>
              </thead>
              <tbody>
                ${bvcRowsHtml || '<tr><td colspan="5" class="muted">Live BVC snapshot synced every 2h</td></tr>'}
              </tbody>
            </table>
          </div>
          <p class="muted small note-12" data-i18n="bvc_more">+ 36 emisores adicionales (BNC, BPV, BVL, MVZ.A, RST, TDV.D...) disponibles vía API Key o x402.</p>
        </div>

        <div class="card">
          <div class="section-head mb-10">
            <div>
              <h3 data-i18n="pillar_liq">C. Liquidez Cripto Multi-Exchange &amp; Señales</h3>
              <p class="muted small m-0" data-i18n="pillar_liq_sub">Open Interest agregado (OKX + Hyperliquid), funding, L/S y clusters de liquidación.</p>
            </div>
            <span class="badge mono">${escapeHtml(cfg.prices.liquidity)}</span>
          </div>
          <div class="kpi-grid mb-12">
            <div class="kpi p-12">
              <span class="muted small">Tracked Open Interest</span>
              <div class="kpi-val mono fs-130">${escapeHtml(fmtCompactUsd(liquidityPreview?.tracked_open_interest_usd))}</div>
            </div>
            <div class="kpi p-12">
              <span class="muted small">Fear &amp; Greed / BTC Dom.</span>
              <div class="kpi-val mono fs-130">${fng !== null ? fng : "—"} · ${liquidityPreview?.btc_dominance_pct ? `${liquidityPreview.btc_dominance_pct.toFixed(1)}%` : "—"}</div>
            </div>
          </div>
          <div>
            <div class="bar-row-top">
              <span class="txt-ok mono">Longs ${longPct}%</span>
              <span class="txt-err mono">Shorts ${shortPct}%</span>
            </div>
            <div class="ratio-bar" aria-label="Global Long Short Ratio">
              <div class="ratio-long" data-w="${longPct}"></div>
              <div class="ratio-short" data-w="${shortPct}"></div>
            </div>
          </div>
          <p class="muted small note-10" data-i18n="liq_more">Desbloquea niveles exactos de liquidación (100x/50x/25x/10x), squeeze_risk y señales RSI/EMA/ATR en /api/v1/liquidity y /api/v1/crypto/signals.</p>
        </div>
      </div>
    </section>

    <!-- 3. SERVICES & PRICING -->
    <section id="pricing">
      <div class="section-head">
        <div>
          <h2 data-i18n="price_title">3. Servicios y Modalidades de Acceso</h2>
          <p class="muted small sub-tight" data-i18n="price_sub">Elige entre pago autónomo por consulta (x402), clave prepagada sin wallet o integración a medida.</p>
        </div>
      </div>

      <div class="grid-3">
        <div class="plan">
          <div>
            <span class="badge">x402 v2 · Autónomo</span>
            <h3 class="mt-10" data-i18n="plan1_name">Pay-Per-Call (Agentes IA)</h3>
            <div class="plan-price mono">$0.005–$0.015</div>
            <p class="muted small" data-i18n="plan1_desc">USDC por llamada en Base o Solana Mainnet vía PayAI. Sin cuentas ni suscripciones.</p>
            <ul>
              <li data-i18n="plan1_f1">Liquidación on-chain automática (HTTP 402)</li>
              <li data-i18n="plan1_f2">Compatible con @x402/fetch, Poncho y PayAI</li>
              <li data-i18n="plan1_f3">Discovery estándar: OpenAPI, x402.json, ard.json</li>
            </ul>
          </div>
          <a class="btn" href="#console" data-i18n="plan1_cta">Inspeccionar HTTP 402</a>
        </div>

        <div class="plan featured">
          <div>
            <span class="badge ok" data-i18n="plan2_tag">Recomendado · Sin Wallet</span>
            <h3 class="mt-10" data-i18n="plan2_name">Prepaid API Key (HTTP + MCP)</h3>
            <div class="plan-price mono">Trial · $15–$39<span class="muted small">/mes</span></div>
            <p class="muted small" data-i18n="plan2_desc">Acceso inmediato con cabecera X-API-Key. Pagable en USDC/USDT (Base, Solana o TRC20).</p>
            <ul>
              <li data-i18n="plan2_f1">Desbloquea los 10 endpoints /api/v1/* sin HTTP 402</li>
              <li data-i18n="plan2_f2">Desbloquea las 13 tools del Remote MCP (Claude/Cursor)</li>
              <li data-i18n="plan2_f3">Clave de evaluación gratuita disponible para probar</li>
            </ul>
          </div>
          <a class="btn primary" href="mailto:viillarroel1961@gmail.com?subject=latam-x402%20Prepaid%20API%20Key%20Request" data-i18n="plan2_cta">Solicitar Clave Trial / Plan</a>
        </div>

        <div class="plan">
          <div>
            <span class="badge" data-i18n="plan3_tag">Empresas &amp; Mesas</span>
            <h3 class="mt-10" data-i18n="plan3_name">Feeds y Alertas a Medida</h3>
            <div class="plan-price mono" data-i18n="plan3_price">A medida</div>
            <p class="muted small" data-i18n="plan3_desc">Para fintechs de remesas, tesorería LatAm o bots que requieren SLA y alertas push.</p>
            <ul>
              <li data-i18n="plan3_f1">Refresco acelerado (cada 5–15 min) según necesidad</li>
              <li data-i18n="plan3_f2">Webhooks / alertas Telegram ante saltos de brecha</li>
              <li data-i18n="plan3_f3">Países, pares o integraciones privadas adicionales</li>
            </ul>
          </div>
          <a class="btn" href="mailto:viillarroel1961@gmail.com?subject=latam-x402%20Custom%20Feed%20Inquiry" data-i18n="plan3_cta">Hablar por Correo</a>
        </div>
      </div>

      <div class="card mt-16">
        <h3 data-i18n="table_title">Catálogo completo de endpoints pagos</h3>
        <div class="ox-auto">
          <table>
            <thead>
              <tr>
                <th>Endpoint</th>
                <th class="num" data-i18n="col_price">Precio x402</th>
                <th data-i18n="col_desc">Descripción</th>
              </tr>
            </thead>
            <tbody>${paidRows}</tbody>
          </table>
        </div>
      </div>
    </section>

    <!-- 4. LIVE INTERACTIVE CONSOLE & MCP -->
    <section id="console">
      <div class="section-head">
        <div>
          <h2 data-i18n="console_title">4. Consola Interactiva en Vivo, API Key &amp; Remote MCP</h2>
          <p class="muted small sub-tight" data-i18n="console_sub">Prueba respuestas reales directo desde tu navegador o copia la configuración para Claude / Cursor / Windsurf.</p>
        </div>
      </div>

      <div class="card mb-16">
        <div class="btn-row" id="demo-buttons">
          <button type="button" class="btn primary sm" data-demo="/api/demo/latam-fx">GET /api/demo/latam-fx</button>
          <button type="button" class="btn sm" data-demo="/api/demo/bcv">GET /api/demo/bcv</button>
          <button type="button" class="btn sm" data-demo="/api/health">GET /api/health</button>
          <button type="button" class="btn sm" data-demo="/api/v1/latam-fx">Inspect HTTP 402</button>
        </div>

        <div class="key-bar">
          <input id="api-key-input" class="input mono" type="password" autocomplete="off" spellcheck="false" placeholder="X-API-Key (opcional — nunca se guarda en el navegador)" />
          <button type="button" class="btn sm" id="btn-check-key" data-i18n="btn_verify_key">Verificar Clave</button>
          <button type="button" class="btn sm" id="btn-test-paid" data-i18n="btn_test_key">Probar /api/v1/latam-fx</button>
        </div>
        <pre id="demo-out">// Click any endpoint above to inspect real JSON output...</pre>
      </div>

      <div class="grid-2">
        <div class="card">
          <h3 data-i18n="mcp_title">Remote MCP (Claude, Cursor, Windsurf)</h3>
          <p class="muted small mt-0" data-i18n="mcp_desc">Alojado directamente en /api/mcp (sin intermediarios). 3 herramientas gratuitas + 10 pagas con X-API-Key o x402.</p>
          <button type="button" class="btn sm" data-copy="mcp-code" data-msg="mcp-msg" data-i18n="btn_copy_mcp">Copiar Config MCP</button>
          <span id="mcp-msg" class="copy-msg"></span>
          <pre id="mcp-code">${escapeHtml(mcpSnippet)}</pre>
        </div>

        <div class="card">
          <h3 data-i18n="curl_title">Inicio Rápido (cURL &amp; Ejemplos Node.js)</h3>
          <p class="muted small mt-0" data-i18n="curl_desc">Scripts ejecutables sin dependencias en GitHub (Treasury FX Guard, Remittance Quote y Research BVC+Crypto).</p>
          <div class="btn-row">
            <button type="button" class="btn sm" data-copy="curl-code" data-msg="curl-msg" data-i18n="btn_copy_curl">Copiar cURL</button>
            <a class="btn sm" href="https://github.com/viillarroel1961-cmd/latam-x402/tree/main/examples" target="_blank" rel="noopener noreferrer" data-i18n="btn_examples">Ver Ejemplos en GitHub</a>
            <span id="curl-msg" class="copy-msg"></span>
          </div>
          <pre id="curl-code"># 1. Muestra gratuita en vivo (VE &amp; AR)
curl -s ${escapeHtml(origin)}/api/demo/latam-fx

# 2. Endpoint pago con Prepaid API Key (sin wallet)
curl -s -H "X-API-Key: YOUR_KEY" ${escapeHtml(origin)}/api/v1/latam-fx/anomalies

# 3. Endpoint pago vía x402 (retorna HTTP 402 + PAYMENT-REQUIRED)
curl -i ${escapeHtml(origin)}/api/v1/latam-fx/anomalies</pre>
        </div>
      </div>
    </section>

    <!-- 5. SECURITY & ARCHITECTURE -->
    <section id="security">
      <div class="section-head">
        <div>
          <h2 data-i18n="sec_title">5. Seguridad, Custodia y Transparencia Técnica</h2>
          <p class="muted small sub-tight" data-i18n="sec_sub">Diseñado con endurecimiento HTTP de producción y principio de mínimo privilegio.</p>
        </div>
      </div>
      <div class="grid-3">
        <div class="sec-item">
          <div class="sec-tag">CSP + HTTP Hardening</div>
          <h3 class="mt-6" data-i18n="sec1_t">Política CSP estricta con Nonce</h3>
          <p class="muted small m-0" data-i18n="sec1_d">Cero scripts/CDNs de terceros, cero handlers inline, HSTS preload, X-Frame-Options: DENY, nosniff y COOP/CORP activos en cada respuesta.</p>
        </div>
        <div class="sec-item">
          <div class="sec-tag">Auth &amp; Anti-Bruteforce</div>
          <h3 class="mt-6" data-i18n="sec2_t">Claves en tiempo constante</h3>
          <p class="muted small m-0" data-i18n="sec2_d">Validación SHA-256 + timingSafeEqual, expiración por clave, rate-limit HTTP 429 ante fallos repetidos y cero persistencia de llaves en el navegador.</p>
        </div>
        <div class="sec-item">
          <div class="sec-tag">Non-Custodial &amp; Provenance</div>
          <h3 class="mt-6" data-i18n="sec3_t">Sin custodia y evidencia auditable</h3>
          <p class="muted small m-0" data-i18n="sec3_d">Pagos x402 liquidados directamente on-chain vía PayAI sin llaves privadas en el servidor. Cada dato incluye fuente, metodología y timestamp UTC.</p>
        </div>
      </div>
    </section>

    <footer>
      <div>
        Base: <span class="mono">${escapeHtml(cfg.payTo)}</span>${cfg.solanaPayTo ? ` · Solana: <span class="mono">${escapeHtml(cfg.solanaPayTo)}</span>` : ""}
      </div>
      <div>
        <a href="/api/mcp">Remote MCP</a> ·
        <a href="/.well-known/x402.json">x402.json</a> ·
        <a href="/.well-known/ard.json">ard.json</a> ·
        <a href="/llms.txt">llms.txt</a> ·
        <a href="https://tryponcho.com/m/latam-x402.vercel.app" target="_blank" rel="noopener noreferrer">Poncho / x402scan</a> ·
        <a href="https://github.com/viillarroel1961-cmd/latam-x402" target="_blank" rel="noopener noreferrer">GitHub</a>
      </div>
    </footer>
  </main>

  <script type="application/json" id="initial-data">${escapeJsonForScript(clientSafeState)}</script>
  <script nonce="${escapeHtml(nonce)}">
    (function () {
      const stateEl = document.getElementById("initial-data");
      const STATE = stateEl ? JSON.parse(stateEl.textContent || "{}") : { samples: [] };
      const SAMPLES = Array.isArray(STATE.samples) ? STATE.samples : [];

      // Apply data-w widths via JS (keeps zero inline style attributes under strict CSP)
      document.querySelectorAll("[data-w]").forEach((el) => {
        const w = Number(el.getAttribute("data-w"));
        if (Number.isFinite(w)) el.style.width = Math.max(0, Math.min(100, w)) + "%";
      });

      // Bilingual dictionary (ES / EN)
      const I18N = {
        es: {
          nav_sim: "Simulador",
          nav_prev: "Ejemplos Visuales",
          nav_price: "Servicios y Planes",
          nav_api: "API & MCP",
          nav_sec: "Seguridad",
          hero_title: "Inteligencia cambiaria y de mercados LatAm lista para apps fintech y agentes de IA",
          hero_sub: "Tasa oficial vs. paralelo vs. Binance USDT P2P en 8 países de Latinoamérica con radar de anomalías y evidencia auditable, Bolsa de Valores de Caracas en USD y liquidez cripto multi-exchange. Sin scrapers rotos.",
          cta_sim: "Probar Simulador en Vivo",
          cta_key: "Solicitar API Key Trial",
          kpi_top_spread: "Mayor brecha LatAm detectada hoy",
          kpi_top_note: "Diferencia real entre tipo de cambio oficial y mediana Binance USDT P2P",
          kpi_countries: "Países LatAm",
          kpi_alerts: "alertas activas hoy",
          kpi_bvc: "Emisores BVC / Feeds",
          kpi_sync: "Actualización automática cada 2h",
          sim_title: "1. Simulador Visual en Vivo — Treasury Guard & Remesas",
          sim_sub: "Calcula en tiempo real el impacto cambiario usando los datos públicos en vivo de Venezuela (VE) y Argentina (AR).",
          sim_live_tag: "Datos reales del servidor",
          sim_country_lbl: "País (muestra gratuita en vivo)",
          sim_other_countries: "CO, BR, MX, CL, PE y BO disponibles con Prepaid API Key o x402.",
          sim_amount_lbl: "Monto de la operación (USD)",
          sim_thresh_lbl: "Umbral máximo de brecha para aprobación automática (%)",
          sim_decision_lbl: "Decisión sugerida (Treasury FX Guard)",
          sim_at_official: "Equivalente a tasa oficial",
          sim_at_p2p: "Equivalente a Binance USDT P2P",
          sim_gap_lbl: "Desviación implícita / riesgo cambiario",
          lbl_official: "Oficial",
          lbl_spread: "Brecha",
          locked_badge: "API Key / x402",
          locked_desc: "Tasa oficial, USDT P2P e historial 30d disponibles en /api/v1/latam-fx",
          prev_title: "2. Ejemplos Visuales de lo que Obtienes en la API",
          prev_sub: "Vista previa real de nuestros 3 pilares de datos (muestras públicas + métricas agregadas).",
          pillar_fx: "A. Radar de Anomalías LatAm FX (8 países)",
          pillar_fx_sub: "VE y AR visibles gratis en vivo. Desbloquea CO, BR, MX, CL, PE, BO + historial de 30 días en /api/v1/latam-fx.",
          pillar_bvc: "B. Bolsa de Valores de Caracas (BVC) en USD",
          pillar_bvc_sub: "Valuación cruzada en VES, USD BCV y USD P2P (muestra de 2 emisores destacados).",
          bvc_more: "+ 36 emisores adicionales (BNC, BPV, BVL, MVZ.A, RST, TDV.D...) disponibles vía API Key o x402.",
          pillar_liq: "C. Liquidez Cripto Multi-Exchange & Señales",
          pillar_liq_sub: "Open Interest agregado (OKX + Hyperliquid), funding, L/S y clusters de liquidación.",
          liq_more: "Desbloquea niveles exactos de liquidación (100x/50x/25x/10x), squeeze_risk y señales RSI/EMA/ATR en /api/v1/liquidity y /api/v1/crypto/signals.",
          price_title: "3. Servicios y Modalidades de Acceso",
          price_sub: "Elige entre pago autónomo por consulta (x402), clave prepagada sin wallet o integración a medida.",
          plan1_name: "Pay-Per-Call (Agentes IA)",
          plan1_desc: "USDC por llamada en Base o Solana Mainnet vía PayAI. Sin cuentas ni suscripciones.",
          plan1_f1: "Liquidación on-chain automática (HTTP 402)",
          plan1_f2: "Compatible con @x402/fetch, Poncho y PayAI",
          plan1_f3: "Discovery estándar: OpenAPI, x402.json, ard.json",
          plan1_cta: "Inspeccionar HTTP 402",
          plan2_tag: "Recomendado · Sin Wallet",
          plan2_name: "Prepaid API Key (HTTP + MCP)",
          plan2_desc: "Acceso inmediato con cabecera X-API-Key. Pagable en USDC/USDT (Base, Solana o TRC20).",
          plan2_f1: "Desbloquea los 10 endpoints /api/v1/* sin HTTP 402",
          plan2_f2: "Desbloquea las 13 tools del Remote MCP (Claude/Cursor)",
          plan2_f3: "Clave de evaluación gratuita disponible para probar",
          plan2_cta: "Solicitar Clave Trial / Plan",
          plan3_tag: "Empresas & Mesas",
          plan3_name: "Feeds y Alertas a Medida",
          plan3_price: "A medida",
          plan3_desc: "Para fintechs de remesas, tesorería LatAm o bots que requieren SLA y alertas push.",
          plan3_f1: "Refresco acelerado (cada 5–15 min) según necesidad",
          plan3_f2: "Webhooks / alertas Telegram ante saltos de brecha",
          plan3_f3: "Países, pares o integraciones privadas adicionales",
          plan3_cta: "Hablar por Correo",
          table_title: "Catálogo completo de endpoints pagos",
          col_price: "Precio x402",
          col_desc: "Descripción",
          console_title: "4. Consola Interactiva en Vivo, API Key & Remote MCP",
          console_sub: "Prueba respuestas reales directo desde tu navegador o copia la configuración para Claude / Cursor / Windsurf.",
          btn_verify_key: "Verificar Clave",
          btn_test_key: "Probar /api/v1/latam-fx",
          mcp_title: "Remote MCP (Claude, Cursor, Windsurf)",
          mcp_desc: "Alojado directamente en /api/mcp (sin intermediarios). 3 herramientas gratuitas + 10 pagas con X-API-Key o x402.",
          btn_copy_mcp: "Copiar Config MCP",
          curl_title: "Inicio Rápido (cURL & Ejemplos Node.js)",
          curl_desc: "Scripts ejecutables sin dependencias en GitHub (Treasury FX Guard, Remittance Quote y Research BVC+Crypto).",
          btn_copy_curl: "Copiar cURL",
          btn_examples: "Ver Ejemplos en GitHub",
          sec_title: "5. Seguridad, Custodia y Transparencia Técnica",
          sec_sub: "Diseñado con endurecimiento HTTP de producción y principio de mínimo privilegio.",
          sec1_t: "Política CSP estricta con Nonce",
          sec1_d: "Cero scripts/CDNs de terceros, cero handlers inline, HSTS preload, X-Frame-Options: DENY, nosniff y COOP/CORP activos en cada respuesta.",
          sec2_t: "Claves en tiempo constante",
          sec2_d: "Validación SHA-256 + timingSafeEqual, expiración por clave, rate-limit HTTP 429 ante fallos repetidos y cero persistencia de llaves en el navegador.",
          sec3_t: "Sin custodia y evidencia auditable",
          sec3_d: "Pagos x402 liquidados directamente on-chain vía PayAI sin llaves privadas en el servidor. Cada dato incluye fuente, metodología y timestamp UTC.",
        },
        en: {
          nav_sim: "Simulator",
          nav_prev: "Visual Previews",
          nav_price: "Services & Pricing",
          nav_api: "API & MCP",
          nav_sec: "Security",
          hero_title: "Auditable LatAm FX & Market Intelligence built for fintechs and AI agents",
          hero_sub: "Official FX vs. parallel vs. Binance USDT P2P across 8 LatAm countries with anomaly scoring and auditable provenance, Caracas Stock Exchange in USD, and multi-exchange crypto liquidity. Zero broken scrapers.",
          cta_sim: "Try Live Simulator",
          cta_key: "Request Trial API Key",
          kpi_top_spread: "Highest LatAm FX spread today",
          kpi_top_note: "Live divergence between official FX rate and Binance USDT P2P median",
          kpi_countries: "LatAm Countries",
          kpi_alerts: "active alerts today",
          kpi_bvc: "BVC Issuers / Feeds",
          kpi_sync: "Automated sync every 2h",
          sim_title: "1. Live Visual Simulator — Treasury Guard & Remittances",
          sim_sub: "Simulate real FX spread impact using live public data for Venezuela (VE) and Argentina (AR).",
          sim_live_tag: "Live server data",
          sim_country_lbl: "Country (free live sample)",
          sim_other_countries: "CO, BR, MX, CL, PE & BO available with Prepaid API Key or x402.",
          sim_amount_lbl: "Transaction amount (USD)",
          sim_thresh_lbl: "Max spread threshold for auto-approval (%)",
          sim_decision_lbl: "Suggested decision (Treasury FX Guard)",
          sim_at_official: "Local value at official rate",
          sim_at_p2p: "Local value at Binance USDT P2P",
          sim_gap_lbl: "Implied FX gap / slippage risk",
          lbl_official: "Official",
          lbl_spread: "Spread",
          locked_badge: "API Key / x402",
          locked_desc: "Official rate, USDT P2P & 30d history unlocked via /api/v1/latam-fx",
          prev_title: "2. Visual Previews of What You Get",
          prev_sub: "Live preview of our 3 core data pillars (public samples + aggregate metrics).",
          pillar_fx: "A. LatAm FX Anomaly Radar (8 countries)",
          pillar_fx_sub: "VE & AR live for free. Unlock CO, BR, MX, CL, PE, BO + 30-day rolling history at /api/v1/latam-fx.",
          pillar_bvc: "B. Caracas Stock Exchange (BVC) in USD",
          pillar_bvc_sub: "Cross-valued in VES, USD BCV & USD P2P (sample of 2 featured issuers).",
          bvc_more: "+ 36 additional issuers (BNC, BPV, BVL, MVZ.A, RST, TDV.D...) available via API Key or x402.",
          pillar_liq: "C. Multi-Exchange Crypto Liquidity & Signals",
          pillar_liq_sub: "Aggregated Open Interest (OKX + Hyperliquid), funding, L/S & liquidation magnet clusters.",
          liq_more: "Unlock exact liquidation clusters (100x/50x/25x/10x), squeeze_risk & RSI/EMA/ATR signals at /api/v1/liquidity & /api/v1/crypto/signals.",
          price_title: "3. Services & Access Plans",
          price_sub: "Choose autonomous pay-per-call (x402), wallet-free prepaid API keys, or custom enterprise feeds.",
          plan1_name: "Pay-Per-Call (AI Agents)",
          plan1_desc: "USDC per call on Base or Solana Mainnet via PayAI. Zero accounts, zero sign-up.",
          plan1_f1: "Autonomous on-chain settlement (HTTP 402)",
          plan1_f2: "Works with @x402/fetch, Poncho & PayAI",
          plan1_f3: "Machine discovery: OpenAPI, x402.json, ard.json",
          plan1_cta: "Inspect HTTP 402",
          plan2_tag: "Recommended · No Wallet",
          plan2_name: "Prepaid API Key (HTTP + MCP)",
          plan2_desc: "Instant access via X-API-Key header. Payable in USDC/USDT (Base, Solana, or TRC20).",
          plan2_f1: "Unlocks all 10 /api/v1/* endpoints (bypasses 402)",
          plan2_f2: "Unlocks all 13 Remote MCP tools (Claude/Cursor)",
          plan2_f3: "Free evaluation trial key available on request",
          plan2_cta: "Request Trial / Prepaid Key",
          plan3_tag: "Fintechs & Desks",
          plan3_name: "Custom Feeds & Alerts",
          plan3_price: "Custom",
          plan3_desc: "For remittance fintechs, LatAm treasury desks, or bots needing higher frequency & push alerts.",
          plan3_f1: "Faster refresh intervals (5–15 min) on request",
          plan3_f2: "Telegram / Webhook alerts on spread jumps",
          plan3_f3: "Additional countries, pairs, or private integrations",
          plan3_cta: "Contact via Email",
          table_title: "Full paid endpoints catalog",
          col_price: "x402 Price",
          col_desc: "Description",
          console_title: "4. Live Interactive Console, API Key & Remote MCP",
          console_sub: "Test real responses straight from your browser or copy config for Claude / Cursor / Windsurf.",
          btn_verify_key: "Verify Key",
          btn_test_key: "Test /api/v1/latam-fx",
          mcp_title: "Remote MCP (Claude, Cursor, Windsurf)",
          mcp_desc: "Self-hosted directly at /api/mcp (no middleman). 3 free tools + 10 paid tools via X-API-Key or x402.",
          btn_copy_mcp: "Copy MCP Config",
          curl_title: "Quickstart (cURL & Node.js Examples)",
          curl_desc: "Zero-dependency runnable scripts on GitHub (Treasury FX Guard, Remittance Quote & BVC+Crypto Research).",
          btn_copy_curl: "Copy cURL",
          btn_examples: "View GitHub Examples",
          sec_title: "5. Security, Non-Custody & Provenance",
          sec_sub: "Built with production HTTP hardening and least-privilege principles.",
          sec1_t: "Strict Nonce-Based CSP",
          sec1_d: "Zero third-party scripts/CDNs, zero inline handlers, HSTS preload, X-Frame-Options: DENY, nosniff, and COOP/CORP on every response.",
          sec2_t: "Constant-Time Key Auth",
          sec2_d: "SHA-256 + timingSafeEqual validation, per-key expiration, HTTP 429 anti-bruteforce rate limiting, and zero key storage in the browser.",
          sec3_t: "Non-Custodial & Auditable",
          sec3_d: "x402 payments settle directly on-chain via PayAI with no server private keys. Every payload ships with source, methodology, and UTC timestamp.",
        },
      };

      let currentLang = (navigator.language || "es").toLowerCase().startsWith("es") ? "es" : "en";
      function setLang(lang) {
        currentLang = lang === "en" ? "en" : "es";
        document.documentElement.lang = currentLang;
        document.getElementById("btn-lang-es").classList.toggle("active", currentLang === "es");
        document.getElementById("btn-lang-en").classList.toggle("active", currentLang === "en");
        const dict = I18N[currentLang];
        document.querySelectorAll("[data-i18n]").forEach((el) => {
          const k = el.getAttribute("data-i18n");
          if (k && dict[k]) el.textContent = dict[k];
        });
        document.querySelectorAll("[data-es][data-en]").forEach((el) => {
          const val = el.getAttribute(currentLang === "en" ? "data-en" : "data-es");
          if (val) el.textContent = val;
        });
        const keyInput = document.getElementById("api-key-input");
        if (keyInput) {
          keyInput.placeholder =
            currentLang === "en"
              ? "X-API-Key (optional — never stored in browser)"
              : "X-API-Key (opcional — nunca se guarda en el navegador)";
        }
        renderSim();
      }

      document.getElementById("btn-lang-es").addEventListener("click", () => setLang("es"));
      document.getElementById("btn-lang-en").addEventListener("click", () => setLang("en"));

      // Simulator logic
      let selectedCountry = SAMPLES[0]?.code || "VE";
      const usdInput = document.getElementById("sim-usd");
      const threshInput = document.getElementById("sim-threshold");

      function fmtMoney(n, dec) {
        return Number(n).toLocaleString("en-US", {
          minimumFractionDigits: dec,
          maximumFractionDigits: dec,
        });
      }

      function renderSim() {
        const item = SAMPLES.find((s) => s.code === selectedCountry) || SAMPLES[0];
        if (!item) return;
        const usd = Math.max(10, Math.min(10000000, Number(usdInput.value) || 10000));
        const maxSpread = Math.max(1, Math.min(50, Number(threshInput.value) || 8));
        const off = Number(item.official_usd || 0);
        const p2p = Number(item.usdt_p2p_mid || 0);
        const spread = Number(item.spread_vs_official_pct || 0);

        const localOff = usd * off;
        const localP2p = usd * p2p;
        const gapUsd = p2p > 0 ? Math.abs(localP2p - localOff) / p2p : 0;

        let decision = "APPROVE";
        let pillCls = "pill pill-normal";
        if (item.anomaly_level === "extreme" || Math.abs(spread) >= maxSpread * 1.5) {
          decision = "BLOCK_AND_ESCALATE";
          pillCls = "pill pill-extreme";
        } else if (item.anomaly_level === "high" || Math.abs(spread) >= maxSpread) {
          decision = "MANUAL_REVIEW";
          pillCls = "pill pill-high";
        } else if (item.anomaly_level === "elevated") {
          decision = "APPROVE_WITH_CAUTION";
          pillCls = "pill pill-elevated";
        }

        const maxLocal = Math.max(localOff, localP2p, 1);
        document.getElementById("sim-decision").textContent = decision;
        const pill = document.getElementById("sim-pill");
        pill.className = pillCls;
        pill.textContent = (item.anomaly_level || "normal").toUpperCase() + " (" + (item.anomaly_score || 0) + "/100)";

        document.getElementById("sim-off-val").textContent = fmtMoney(localOff, 2) + " " + item.currency + " (@ " + fmtMoney(off, 2) + ")";
        document.getElementById("sim-p2p-val").textContent = fmtMoney(localP2p, 2) + " " + item.currency + " (@ " + fmtMoney(p2p, 2) + ")";
        document.getElementById("sim-bar-off").style.width = Math.round((localOff / maxLocal) * 100) + "%";
        document.getElementById("sim-bar-p2p").style.width = Math.round((localP2p / maxLocal) * 100) + "%";
        document.getElementById("sim-gap-usd").textContent = "$" + fmtMoney(gapUsd, 2) + " USD";
        document.getElementById("sim-spread-pct").textContent = (spread >= 0 ? "+" : "") + spread.toFixed(2) + "%";
        document.getElementById("sim-evidence").textContent =
          "Sources: " + item.official_source + " vs " + item.usdt_source + " | UTC: " + (STATE.updatedAtUtc || "live");
      }

      document.querySelectorAll("#sim-country-btns button").forEach((btn) => {
        btn.addEventListener("click", () => {
          selectedCountry = btn.getAttribute("data-country") || "VE";
          document.querySelectorAll("#sim-country-btns button").forEach((b) =>
            b.classList.toggle("active-chip", b === btn)
          );
          renderSim();
        });
      });

      document.querySelectorAll("#sim-presets button").forEach((btn) => {
        btn.addEventListener("click", () => {
          usdInput.value = btn.getAttribute("data-usd") || "10000";
          document.querySelectorAll("#sim-presets button").forEach((b) =>
            b.classList.toggle("active-chip", b === btn)
          );
          renderSim();
        });
      });

      usdInput.addEventListener("input", renderSim);
      threshInput.addEventListener("input", renderSim);

      // Console runner
      const outEl = document.getElementById("demo-out");
      async function runRequest(path, withApiKey) {
        outEl.textContent = "Loading " + path + " ...";
        try {
          const headers = { Accept: "application/json" };
          if (withApiKey) {
            const key = (document.getElementById("api-key-input").value || "").trim();
            if (key) headers["X-API-Key"] = key;
          }
          const res = await fetch(path, { headers, credentials: "omit" });
          const pr = res.headers.get("payment-required");
          const authMode = res.headers.get("x-auth-mode");
          const txt = await res.text();
          let formatted = txt;
          try {
            formatted = JSON.stringify(JSON.parse(txt), null, 2);
          } catch {}
          if (res.status === 402 && pr) {
            let decoded = pr;
            try {
              decoded = JSON.stringify(JSON.parse(atob(pr)), null, 2);
            } catch {}
            outEl.textContent = "// HTTP 402 Payment Required (" + path + ")\\n// Decoded PAYMENT-REQUIRED header:\\n" + decoded;
          } else {
            const extra = authMode ? " | X-Auth-Mode: " + authMode : "";
            outEl.textContent = "// HTTP " + res.status + " " + path + extra + "\\n" + formatted;
          }
        } catch (err) {
          outEl.textContent = "Error: " + (err && err.message ? err.message : String(err));
        }
      }

      document.querySelectorAll("#demo-buttons button").forEach((btn) => {
        btn.addEventListener("click", () => {
          const path = btn.getAttribute("data-demo");
          if (path) runRequest(path, false);
        });
      });

      document.getElementById("btn-check-key").addEventListener("click", () => runRequest("/api/key/status", true));
      document.getElementById("btn-test-paid").addEventListener("click", () => runRequest("/api/v1/latam-fx", true));

      // Copy buttons
      document.querySelectorAll("[data-copy]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const src = document.getElementById(btn.getAttribute("data-copy"));
          const msg = document.getElementById(btn.getAttribute("data-msg"));
          if (!src || !navigator.clipboard) return;
          navigator.clipboard.writeText(src.textContent || "").then(() => {
            if (msg) {
              msg.textContent = currentLang === "en" ? "Copied!" : "¡Copiado!";
              setTimeout(() => { msg.textContent = ""; }, 2000);
            }
          });
        });
      });

      setLang(currentLang);
    })();
  </script>
</body>
</html>`;
}
