# latam-x402 — LatAm FX Evidence, BVC & Crypto Liquidity API

**Live Portal & Interactive Simulator:** [https://latam-x402.vercel.app](https://latam-x402.vercel.app)

**latam-x402** is a production market-intelligence API and self-hosted **Remote MCP** server built for fintechs, remittance & treasury teams, quantitative bots, and autonomous AI agents.

Instead of maintaining fragile scrapers across fragmented Latin American portals, consume normalized, timestamped JSON with auditable provenance — accessible via **Prepaid API Keys (`X-API-Key`)**, autonomous **x402 v2** micropayments (**Base & Solana USDC** via PayAI), or **Remote MCP** (`/api/mcp`).

---

## Core Data Services

- **LatAm FX Evidence & Anomaly Radar (`/api/v1/latam-fx`, `/api/v1/latam-fx/anomalies`)**  
  Official exchange rate vs. parallel/MEP/CCL vs. Binance USDT P2P/Spot spreads across **8 LatAm countries** (`VE`, `AR`, `CO`, `BR`, `MX`, `CL`, `PE`, `BO`), with 0–100 anomaly scoring, 24h spread jumps, auditable source provenance, and rolling 30-day history.
- **Venezuela BCV & USDT P2P Spread (`/api/v1/bcv`)**  
  Official Central Bank of Venezuela (BCV) USD & EUR rates paired with live Binance P2P USDT/VES mid-price, spread %, and rolling daily history (`?days=30..365`).
- **Caracas Stock Exchange in USD (`/api/v1/bvc`, `/api/v1/bvc/:ticker`)**  
  38 Bolsa de Valores de Caracas (BVC) equities normalized simultaneously in **VES**, **USD (BCV)**, and **USD (USDT P2P)**, plus daily turnover and volume.
- **Multi-Exchange Crypto Liquidity & Technical Signals (`/api/v1/liquidity`, `/api/v1/crypto/signals`, `/api/v1/crypto`)**  
  Aggregated Open Interest, funding, global Long/Short ratios, leverage liquidation magnet clusters (`100x`/`50x`/`25x`/`10x`), squeeze risk regimes, and pre-computed RSI(14), EMA 20/50/200, ATR%, and 20d S/R levels.
- **Polymarket & Unified Ecosystem (`/api/v1/predictions`, `/api/v1/ecosystem`)**  
  Top 40 liquid Polymarket prediction markets and an all-in-one cross-market JSON payload with LatAm ratios.

---

## Access Modes & Plans

| Mode | Best For | Pricing | Highlights |
|---|---|---|---|
| **Pay-Per-Call (`x402 v2`)** | Autonomous AI agents & scripts | `$0.005` – `$0.015` USDC / call | Base & Solana Mainnet via PayAI. Zero sign-up, instant on-chain settlement. |
| **Prepaid API Key (`X-API-Key`)** | Fintechs, apps & MCP users (no wallet) | **Free Trial** · `$15`–`$39`/mo | Unlocks all 10 `/api/v1/*` routes and all 13 Remote MCP tools. Payable in USDC/USDT (Base, Solana, TRC20). |
| **Custom Feeds & Alerts** | Treasury desks & remittance platforms | Custom | Higher refresh frequency (5–15 min), Telegram/Webhook spread jump alerts, or additional LatAm corridors. |

> **Request a Free Trial or Prepaid Key:** email `viillarroel1961@gmail.com` with subject `latam-x402 Prepaid API Key Request`.

---

## Quickstart (Try Live in 10 Seconds)

### 1. Free Live Samples (No Key or Wallet Required)
```bash
# Live Venezuela & Argentina FX vs. Binance USDT P2P + anomaly score
curl -s https://latam-x402.vercel.app/api/demo/latam-fx

# Live Venezuela BCV USD/EUR + USDT P2P snapshot
curl -s https://latam-x402.vercel.app/api/demo/bcv
```

### 2. Authenticated Request via Prepaid API Key
```bash
# Verify your key without consuming quota (free)
curl -s -H "X-API-Key: YOUR_KEY" https://latam-x402.vercel.app/api/key/status

# Fetch full 8-country LatAm FX anomaly radar
curl -s -H "X-API-Key: YOUR_KEY" https://latam-x402.vercel.app/api/v1/latam-fx/anomalies
```

### 3. Connect via Remote MCP (Claude Desktop, Cursor, Windsurf)
```json
{
  "mcpServers": {
    "latam-x402": {
      "url": "https://latam-x402.vercel.app/api/mcp",
      "headers": {
        "X-API-Key": "OPTIONAL_PREPAID_API_KEY"
      }
    }
  }
}
```
Includes **3 free tools** out of the box (`get_api_health`, `get_latam_fx_sample`, `get_bcv_sample`) + **10 paid tools** unlocked via `X-API-Key` or `x402`. Full MCP setup guide: [`llms-install.md`](./llms-install.md).

### 4. Runnable Use-Case Examples (Node.js ≥20, Zero Dependencies)
Ready-to-run scripts in [`examples/`](./examples/README.md):
- [`examples/treasury-fx-guard.mjs`](./examples/treasury-fx-guard.mjs) — Evaluates USD→LatAm payouts (`APPROVE` / `MANUAL_REVIEW` / `BLOCK_AND_ESCALATE`) with implied USD FX gap.
- [`examples/remittance-quote.mjs`](./examples/remittance-quote.mjs) — Auditable official vs. USDT P2P remittance quote calculator.
- [`examples/research-bvc-crypto.mjs`](./examples/research-bvc-crypto.mjs) — Combined Caracas Stock Exchange + multi-exchange crypto liquidity briefing.

---

## Endpoints & x402 Pricing

| Endpoint | Price (x402) | Description |
|---|---|---|
| `GET /` | Free | Interactive bilingual web portal & live Treasury/Remittance simulator (`?format=json` for raw JSON) |
| `GET /api/health` | Free | Service health, auth status & UTC freshness timestamps across all 8 feeds |
| `GET /api/demo/latam-fx` | Free | Live sample: VE & AR official FX vs. Binance USDT P2P, spread & anomaly score |
| `GET /api/demo/bcv` | Free | Live sample: Venezuela BCV USD/EUR + USDT P2P snapshot |
| `GET /api/key/status` | Free | Validate a Prepaid API Key (`X-API-Key` / `Bearer`) without consuming quota |
| `GET /api/docs` / `/openapi.json` | Free | OpenAPI 3.1 specification + `x-x402` & `ApiKeyAuth` security schemes |
| `GET /api/v1/latam-fx` | `$0.01` | 8 LatAm countries official vs. parallel vs. USDT P2P + evidence & 30d history (`?country=AR`) |
| `GET /api/v1/latam-fx/anomalies` | `$0.01` | Ranked LatAm FX spread anomalies, severity scores & daily spread jumps (`?minLevel=elevated`) |
| `GET /api/v1/bcv` | `$0.005` | BCV USD/EUR + USDT P2P + spread + rolling daily history (`?days=30`) |
| `GET /api/v1/bvc` | `$0.01` | Bolsa de Caracas (38 equities) in VES, USD BCV & USD P2P (`?onlyPriced=true`) |
| `GET /api/v1/bvc/:ticker` | `$0.01` | Single BVC equity quote (e.g. `BVCC`, `BNC`, `BPV`, `MVZ.A`, `RST`) |
| `GET /api/v1/liquidity` | `$0.01` | Multi-exchange liquidation clusters, OI, funding, L/S & squeeze risk (`?symbol=BTC`) |
| `GET /api/v1/crypto/signals` | `$0.005` | Pre-computed RSI(14) 4h/1d, EMA 20/50/200, ATR%, 20d S/R & trend (`?symbol=BTC`) |
| `GET /api/v1/crypto` | `$0.005` | Global crypto spot 24h prices, volume & perpetual funding (`?symbol=BTC`) |
| `GET /api/v1/predictions` | `$0.005` | Top 40 liquid Polymarket prediction markets (`?topic=crypto&limit=20`) |
| `GET /api/v1/ecosystem` | `$0.015` | Unified cross-market snapshot + LatAm ratios (`?sections=all`) |

---

## Security & Provenance
- **Non-Custodial Payments:** x402 payments settle directly on-chain (Base & Solana USDC) via PayAI; no user funds or private keys are held on the server.
- **Hardened Authentication & HTTP:** Constant-time `SHA-256` API key verification (`timingSafeEqual`), per-key expiration, `HTTP 429` anti-bruteforce rate limiting, strict per-request nonce CSP, HSTS preload, and `X-Frame-Options: DENY`.
- **Auditable Data:** Every feed carries UTC timestamps, source provenance, and methodology notes.

## Machine Discovery & Reference
- Interactive Portal: `https://latam-x402.vercel.app/`
- Full API Reference (ES): [`DOCS.md`](./DOCS.md)
- OpenAPI 3.1: `https://latam-x402.vercel.app/openapi.json`
- x402 Discovery Manifest: `https://latam-x402.vercel.app/.well-known/x402.json`
- Agent Resource Directory: `https://latam-x402.vercel.app/.well-known/ard.json`
- LLM Index: `https://latam-x402.vercel.app/llms.txt`
- Remote MCP (Streamable HTTP): `https://latam-x402.vercel.app/api/mcp`
- Merchant Page (x402scan / Poncho): `https://tryponcho.com/m/latam-x402.vercel.app`
- Commercial / Trial Key Inquiries: `viillarroel1961@gmail.com`
