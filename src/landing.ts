import type { X402RuntimeConfig } from "./openapi.js";

export interface LandingCountryPreview {
  code: string;
  country: string;
  currency: string;
  official_usd: number | null;
  usdt_p2p_mid: number | null;
  spread_vs_official_pct: number | null;
  anomaly_level?: string;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtNum(n: number | null | undefined, dec = 2): string {
  if (typeof n !== "number" || !Number.isFinite(n)) return "—";
  return n.toLocaleString("en-US", {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  });
}

function badgeColor(level?: string): string {
  switch (level) {
    case "extreme":
      return "#ef4444";
    case "high":
      return "#f97316";
    case "elevated":
      return "#eab308";
    default:
      return "#22c55e";
  }
}

export function renderLandingHtml(opts: {
  origin: string;
  cfg: X402RuntimeConfig;
  updatedAtUtc: string | null;
  countries: LandingCountryPreview[];
}): string {
  const { origin, cfg, updatedAtUtc, countries } = opts;
  const rowsHtml = countries
    .map((c) => {
      const spread =
        typeof c.spread_vs_official_pct === "number"
          ? `${c.spread_vs_official_pct >= 0 ? "+" : ""}${c.spread_vs_official_pct.toFixed(2)}%`
          : "—";
      const lvl = c.anomaly_level || "normal";
      return `<tr>
        <td><strong>${escapeHtml(c.code)}</strong> <span class="muted">${escapeHtml(c.country)}</span></td>
        <td class="mono">${escapeHtml(c.currency)}</td>
        <td class="mono num">${fmtNum(c.official_usd, c.official_usd && c.official_usd < 20 ? 4 : 2)}</td>
        <td class="mono num">${fmtNum(c.usdt_p2p_mid, c.usdt_p2p_mid && c.usdt_p2p_mid < 20 ? 4 : 2)}</td>
        <td class="mono num"><strong>${spread}</strong></td>
        <td><span class="pill" style="background:${badgeColor(lvl)}22;color:${badgeColor(lvl)};border:1px solid ${badgeColor(lvl)}55">${escapeHtml(lvl)}</span></td>
      </tr>`;
    })
    .join("");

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
    ["GET /api/v1/latam-fx", cfg.prices.latamFx, "8 LatAm countries official vs parallel vs Binance USDT P2P + evidence & 30d history"],
    ["GET /api/v1/latam-fx/anomalies", cfg.prices.latamFxAnomalies, "Ranked LatAm FX spread anomalies, severity scores & daily spread jumps"],
    ["GET /api/v1/bcv", cfg.prices.bcv, "Venezuela BCV USD/EUR + USDT P2P spread + rolling daily history (?days=30)"],
    ["GET /api/v1/bvc", cfg.prices.bvc, "Bolsa de Valores de Caracas (38 equities) in VES, USD BCV & USD P2P"],
    ["GET /api/v1/bvc/{ticker}", cfg.prices.bvc, "Single BVC ticker quote (BVCC, BNC, BPV, RST, MVZ.A...)"],
    ["GET /api/v1/liquidity", cfg.prices.liquidity, "Multi-exchange crypto OI, funding, L/S ratios & liquidation magnet clusters"],
    ["GET /api/v1/crypto/signals", cfg.prices.cryptoSignals, "Pre-computed RSI(14) 4h/1d, EMA 20/50/200, ATR%, S/R & funding extremes"],
    ["GET /api/v1/crypto", cfg.prices.crypto, "Global crypto spot 24h prices, volume & perpetual funding rates"],
    ["GET /api/v1/predictions", cfg.prices.predictions, "Top 40 liquid Polymarket prediction markets with live probabilities"],
    ["GET /api/v1/ecosystem", cfg.prices.ecosystem, "Unified all-in-one cross-market snapshot + LatAm ratios"],
  ]
    .map(
      ([ep, price, desc]) => `<tr>
        <td class="mono">${escapeHtml(ep)}</td>
        <td class="mono num"><strong>${escapeHtml(price)}</strong></td>
        <td class="muted">${escapeHtml(desc)}</td>
      </tr>`
    )
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>latam-x402 — LatAm FX Evidence &amp; Market Data API (x402 / MCP)</title>
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <style>
    :root { --bg:#090e1a; --card:#111827; --border:#1f2937; --text:#f3f4f6; --muted:#9ca3af; --accent:#38bdf8; --ok:#22c55e; }
    * { box-sizing:border-box; }
    body { margin:0; font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif; background:var(--bg); color:var(--text); line-height:1.5; }
    .wrap { max-width:1040px; margin:0 auto; padding:32px 20px 64px; }
    header { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:flex-start; gap:16px; border-bottom:1px solid var(--border); padding-bottom:24px; margin-bottom:28px; }
    h1 { margin:0 0 8px; font-size:2rem; letter-spacing:-0.02em; }
    .sub { color:var(--muted); max-width:660px; margin:0; }
    .badges { display:flex; flex-wrap:wrap; gap:8px; margin-top:12px; }
    .badge { font-size:12px; padding:4px 10px; border-radius:999px; background:#1e293b; border:1px solid #334155; color:#e2e8f0; }
    .badge.ok { background:#052e16; border-color:#166534; color:#86efac; }
    .links { display:flex; flex-wrap:wrap; gap:8px; }
    .btn { display:inline-flex; align-items:center; gap:6px; padding:9px 14px; border-radius:8px; font-size:13px; font-weight:600; text-decoration:none; cursor:pointer; border:1px solid #334155; background:#1e293b; color:var(--text); transition:background .15s; }
    .btn:hover { background:#273549; }
    .btn.primary { background:#0284c7; border-color:#0284c7; color:#fff; }
    .btn.primary:hover { background:#0369a1; }
    .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(280px,1fr)); gap:16px; margin-bottom:24px; }
    .card { background:var(--card); border:1px solid var(--border); border-radius:12px; padding:20px; margin-bottom:20px; }
    h2 { margin:0 0 12px; font-size:1.15rem; }
    table { width:100%; border-collapse:collapse; font-size:13.5px; }
    th, td { text-align:left; padding:10px 8px; border-bottom:1px solid var(--border); }
    th { color:var(--muted); font-weight:600; font-size:12px; text-transform:uppercase; letter-spacing:0.04em; }
    .num { text-align:right; }
    .mono { font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; font-size:12.5px; }
    .muted { color:var(--muted); }
    .pill { display:inline-block; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:600; text-transform:uppercase; }
    pre { background:#050811; border:1px solid var(--border); border-radius:8px; padding:14px; overflow:auto; font-size:12px; color:#cbd5e1; max-height:360px; margin:12px 0 0; }
    .demo-bar { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
    .copy-msg { font-size:12px; color:var(--ok); margin-left:8px; }
    footer { margin-top:32px; padding-top:16px; border-top:1px solid var(--border); font-size:12.5px; color:var(--muted); display:flex; flex-wrap:wrap; justify-content:space-between; gap:12px; }
    a { color:var(--accent); }
    @media (max-width:640px) { .hide-sm { display:none; } }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <h1>latam-x402 <span class="muted" style="font-size:1rem;font-weight:400">v1.6.0</span></h1>
        <p class="sub">Machine-readable <strong>LatAm FX Evidence</strong> (official vs. parallel vs. Binance USDT P2P spreads &amp; anomalies), <strong>Bolsa de Caracas</strong> in USD, and multi-exchange <strong>Crypto Liquidity</strong> — accessible via <strong>x402 v2</strong> (${cfg.solanaPayTo ? "Base &amp; Solana USDC" : "Base USDC"}), <strong>Prepaid API Key</strong> (<code>X-API-Key</code>), or self-hosted <strong>Remote MCP</strong>.</p>
        <div class="badges">
          <span class="badge ok">● Live on ${cfg.solanaPayTo ? "Base + Solana Mainnet" : `Base Mainnet (${escapeHtml(cfg.network)})`}</span>
          <span class="badge">x402 v2 · PayAI</span>
          <span class="badge">Remote MCP · 13 tools (3 free)</span>
          <span class="badge">Last sync: ${escapeHtml(updatedAtUtc || "live")}</span>
        </div>
      </div>
      <div class="links">
        <a class="btn primary" href="#demo">Try Free Demo</a>
        <a class="btn" href="/api/docs">OpenAPI 3.1</a>
        <a class="btn" href="/.well-known/x402.json">x402 Manifest</a>
        <a class="btn" href="/llms.txt">llms.txt</a>
        <a class="btn" href="/?format=json">JSON View</a>
      </div>
    </header>

    <section class="card">
      <h2>Live LatAm FX &amp; USDT P2P Spreads (Snapshot)</h2>
      <p class="muted" style="margin-top:0;font-size:13px">Official rate vs. Binance USDT P2P / Spot mid-price with automated anomaly scoring. Use <code>/api/v1/latam-fx</code> for full provenance, evidence &amp; 30-day rolling history.</p>
      <div style="overflow-x:auto">
        <table>
          <thead>
            <tr>
              <th>Country</th>
              <th>CCY</th>
              <th class="num">Official / USD</th>
              <th class="num">USDT Mid</th>
              <th class="num">Spread</th>
              <th>Anomaly</th>
            </tr>
          </thead>
          <tbody>${rowsHtml || '<tr><td colspan="6" class="muted">Loading live feeds...</td></tr>'}</tbody>
        </table>
      </div>
    </section>

    <section class="card" id="demo">
      <h2>Try Live Free Endpoints (No Wallet Required)</h2>
      <p class="muted" style="margin-top:0;font-size:13px">Verify real JSON payloads, freshness timestamps and evidence fields before paying with x402.</p>
      <div class="demo-bar">
        <button class="btn primary" onclick="runDemo('/api/demo/latam-fx')">GET /api/demo/latam-fx</button>
        <button class="btn" onclick="runDemo('/api/demo/bcv')">GET /api/demo/bcv</button>
        <button class="btn" onclick="runDemo('/api/health')">GET /api/health</button>
        <button class="btn" onclick="runDemo('/api/v1/latam-fx')">Inspect HTTP 402</button>
      </div>
      <pre id="demo-out">// Click any button above to inspect live JSON output...</pre>
    </section>

    <div class="grid">
      <section class="card" style="margin-bottom:0">
        <h2>Connect via Remote MCP (Claude, Cursor, Windsurf)</h2>
        <p class="muted" style="margin-top:0;font-size:13px">Hosted directly at <code>/api/mcp</code> — includes <strong>3 free tools</strong> (<code>get_api_health</code>, <code>get_latam_fx_sample</code>, <code>get_bcv_sample</code>) plus 10 paid tools (unlockable with <code>X-API-Key</code> or x402).</p>
        <button class="btn" onclick="copyText('mcp-code','mcp-msg')">Copy MCP Config</button><span id="mcp-msg" class="copy-msg"></span>
        <pre id="mcp-code">${escapeHtml(mcpSnippet)}</pre>
      </section>

      <section class="card" style="margin-bottom:0">
        <h2>Pay-Per-Call (x402) or Prepaid API Key</h2>
        <p class="muted" style="margin-top:0;font-size:13px">Pay per call with x402 (<code>@x402/fetch</code>, Poncho, PayAI) or bypass HTTP 402 with a prepaid <code>X-API-Key</code> header.</p>
        <button class="btn" onclick="copyText('curl-code','curl-msg')">Copy cURL</button><span id="curl-msg" class="copy-msg"></span>
        <pre id="curl-code"># 1. Free real sample (VE &amp; AR)
curl -s ${escapeHtml(origin)}/api/demo/latam-fx

# 2. Paid endpoint via Prepaid API Key (no wallet needed)
curl -s -H "X-API-Key: YOUR_KEY" ${escapeHtml(origin)}/api/v1/latam-fx/anomalies

# 3. Paid endpoint via x402 (returns HTTP 402 + PAYMENT-REQUIRED)
curl -i ${escapeHtml(origin)}/api/v1/latam-fx/anomalies</pre>
      </section>
    </div>

    <section class="card" style="margin-top:20px">
      <h2>x402 Paid Endpoints &amp; Pricing (${cfg.solanaPayTo ? "Base &amp; Solana USDC" : "Base USDC"})</h2>
      <div style="overflow-x:auto">
        <table>
          <thead>
            <tr>
              <th>Endpoint</th>
              <th class="num">Price</th>
              <th>Description</th>
            </tr>
          </thead>
          <tbody>${paidRows}</tbody>
        </table>
      </div>
    </section>

    <section class="card" style="margin-top:20px">
      <h2>Prepaid API Key &amp; Runnable Examples (No x402 Wallet Needed)</h2>
      <p class="muted" style="margin-top:0;font-size:13.5px">Building a treasury bot, remittance app, or LatAm research pipeline without an x402 wallet yet? Use a <strong>Prepaid API Key</strong> via <code>X-API-Key</code> (works on all HTTP routes and Remote MCP, payable in USDC/USDT on Base, Solana, or TRC20; trial keys available for evaluation). Check any key free at <code>GET /api/key/status</code>.</p>
      <div class="demo-bar">
        <a class="btn primary" href="mailto:viillarroel1961@gmail.com?subject=latam-x402%20Prepaid%20API%20Key%20Request">Request Trial / Prepaid API Key</a>
        <a class="btn" href="https://github.com/viillarroel1961-cmd/latam-x402/tree/main/examples" target="_blank" rel="noreferrer">Runnable Examples (Treasury / Remittance / Research)</a>
        <a class="btn" href="/.well-known/ard.json">Agent Directory (ard.json)</a>
      </div>
    </section>

    <footer>
      <div>Base: <span class="mono">${escapeHtml(cfg.payTo)}</span>${cfg.solanaPayTo ? ` · Solana: <span class="mono">${escapeHtml(cfg.solanaPayTo)}</span>` : ""}</div>
      <div>
        <a href="/api/mcp">Remote MCP</a> ·
        <a href="https://tryponcho.com/m/latam-x402.vercel.app" target="_blank" rel="noreferrer">Poncho / x402scan</a> ·
        <a href="https://github.com/viillarroel1961-cmd/latam-x402" target="_blank" rel="noreferrer">GitHub</a>
      </div>
    </footer>
  </div>

  <script>
    async function runDemo(path) {
      const el = document.getElementById('demo-out');
      el.textContent = 'Loading ' + path + ' ...';
      try {
        const res = await fetch(path, { headers: { 'Accept': 'application/json' } });
        const pr = res.headers.get('payment-required');
        const txt = await res.text();
        let formatted = txt;
        try { formatted = JSON.stringify(JSON.parse(txt), null, 2); } catch {}
        if (res.status === 402 && pr) {
          let decoded = pr;
          try { decoded = JSON.stringify(JSON.parse(atob(pr)), null, 2); } catch {}
          el.textContent = '// HTTP 402 Payment Required\\n// Decoded PAYMENT-REQUIRED header:\\n' + decoded;
        } else {
          el.textContent = '// HTTP ' + res.status + ' ' + path + '\\n' + formatted;
        }
      } catch (e) {
        el.textContent = 'Error: ' + e.message;
      }
    }
    function copyText(srcId, msgId) {
      const txt = document.getElementById(srcId).textContent;
      navigator.clipboard?.writeText(txt).then(() => {
        const m = document.getElementById(msgId);
        m.textContent = 'Copied!';
        setTimeout(() => { m.textContent = ''; }, 2000);
      });
    }
  </script>
</body>
</html>`;
}
