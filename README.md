# latam-x402

Unified **LatAm FX Evidence & Market Data API** monetized natively with **[x402](https://x402.org) v2** (**USDC on Base & Solana** via **PayAI** facilitator — zero sign-up, instant autonomous settlement) **and Prepaid API Keys (`X-API-Key`)** for teams and MCP clients without an x402 wallet.

## Why latam-x402?
Financial data across Venezuela, LatAm FX/P2P spreads, Caracas equities, and Crypto derivatives normally lives fragmented across incompatible portals. **latam-x402** unifies and cross-values all of them in clean, timestamped JSON with auditable evidence:

- **LatAm FX & Anomaly Radar (`/api/v1/latam-fx`, `/api/v1/latam-fx/anomalies`)** — Official FX vs. parallel/MEP/CCL vs. Binance USDT P2P/Spot spreads, anomaly scores, and 30d history across 8 countries (`VE`, `AR`, `CO`, `BR`, `MX`, `CL`, `PE`, `BO`).
- **BCV & Venezuela FX (`/api/v1/bcv`)** — Official BCV USD & EUR rates, Binance P2P USDT/VES mid-price, real-time spread %, and rolling daily history.
- **Bolsa de Valores de Caracas (`/api/v1/bvc`, `/api/v1/bvc/:ticker`)** — 38 BVC issuers normalized in **VES**, **USD (BCV)**, and **USD (USDT P2P)**.
- **Crypto Liquidity & Signals (`/api/v1/liquidity`, `/api/v1/crypto/signals`, `/api/v1/crypto`)** — Multi-exchange Open Interest, funding, L/S ratios, liquidation magnet clusters, and pre-computed RSI/EMA/ATR indicators.
- **Polymarket & Unified Ecosystem (`/api/v1/predictions`, `/api/v1/ecosystem`)** — Top liquid prediction markets and an all-in-one cross-market snapshot.

## Pricing (Base USDC via x402)

| Endpoint | Price | Description |
|---|---|---|
| `GET /` | Free | Interactive HTML landing with live LatAm FX preview (`?format=json` for raw JSON) |
| `GET /api/health` | Free | Live status, feed freshness (`age_seconds`, `stale`) & runtime stats |
| `GET /api/demo/latam-fx` | Free | Live free sample: VE & AR official FX vs Binance USDT P2P, spread & anomaly score |
| `GET /api/demo/bcv` | Free | Live free sample: Venezuela BCV USD/EUR + USDT P2P snapshot (no history) |
| `GET /api/docs` / `/api/openapi.json` | Free | OpenAPI 3.1 + x402 discovery manifest + API Key auth spec |
| `GET /api/key/status` | Free | Verify a Prepaid API Key (`X-API-Key`) without consuming quota |
| `GET /api/v1/latam-fx` | `$0.01` | 8 LatAm countries official vs parallel/MEP/CCL vs Binance USDT P2P/Spot + evidence & 30d history (`?country=AR`) |
| `GET /api/v1/latam-fx/anomalies` | `$0.01` | Ranked LatAm FX spread anomalies, severity scores & daily spread jumps (`?minLevel=elevated`) |
| `GET /api/v1/bcv` | `$0.005` | BCV USD/EUR + USDT P2P + spread + rolling daily history (`?days=30`) |
| `GET /api/v1/bvc` | `$0.01` | Bolsa de Caracas in VES, USD BCV & USD P2P (`?onlyPriced=true`) |
| `GET /api/v1/bvc/:ticker` | `$0.01` | Single BVC issuer (e.g. `BVCC`, `BNC`, `MVZ.A`, `RST`) |
| `GET /api/v1/liquidity` | `$0.01` | Multi-exchange liquidation clusters (Binance, Bybit, OKX, Hyperliquid), OI, funding, L/S & squeeze risk (`?symbol=BTC`) |
| `GET /api/v1/crypto` | `$0.005` | Global crypto spot 24h + funding (`?symbol=BTC`) |
| `GET /api/v1/crypto/signals` | `$0.005` | Pre-computed RSI(14) 4h/1d, EMA 20/50/200, ATR%, 20d S/R, trend & funding (`?symbol=BTC`) |
| `GET /api/v1/predictions` | `$0.005` | Most liquid Polymarket prediction markets (`?topic=crypto&limit=20`) |
| `GET /api/v1/ecosystem` | `$0.015` | Full unified cross-market snapshot + LatAm ratios (`?sections=all`) |

## Prepaid API Key (No x402 Wallet Required)
Any `/api/v1/*` endpoint and the self-hosted Remote MCP (`/api/mcp`) accept a prepaid key via `X-API-Key: <key>` or `Authorization: Bearer <key>` to bypass HTTP 402.
- Verify a key free: `curl -s -H "X-API-Key: YOUR_KEY" https://latam-x402.vercel.app/api/key/status`
- Request a trial or prepaid key (USDC/USDT on Base, Solana, or TRC20): `viillarroel1961@gmail.com`

## Documentation & Examples
- Runnable Node.js examples (Treasury FX Guard, Remittance Quote, BVC + Crypto Research): [`examples/`](./examples/README.md)
- Full API reference & real JSON response examples (ES): [`DOCS.md`](./DOCS.md)
- MCP Server installation (Claude Desktop, Cursor, Cline, Windsurf): [`llms-install.md`](./llms-install.md)
- Remote MCP endpoint (Streamable HTTP, self-hosted): `https://latam-x402.vercel.app/api/mcp`
- Machine-readable OpenAPI 3.1: `https://latam-x402.vercel.app/openapi.json`
- x402 discovery manifest: `https://latam-x402.vercel.app/.well-known/x402.json`
- Agent Resource Directory: `https://latam-x402.vercel.app/.well-known/ard.json`
- LLM index: `https://latam-x402.vercel.app/llms.txt`
- Merchant page (x402scan / Poncho): `https://tryponcho.com/m/latam-x402.vercel.app`

## Local Development

```bash
npm install
npm run sync      # Fetches fresh snapshots into data/*.json
npm run typecheck # Verifies TypeScript types
npm run dev       # Starts server on http://localhost:3000
```

## Deploy to Vercel ($0)

1. Push repo to GitHub (`viillarroel1961-cmd/latam-x402`).
2. Import in Vercel and set Environment Variables:
   - `PAY_TO_ADDRESS` = your MetaMask EVM address (`0x...`)
   - `X402_NETWORK` = `eip155:84532` (Base Sepolia testnet first) → switch to `eip155:8453` (Base Mainnet) after testing
   - `X402_FACILITATOR_URL` = `https://facilitator.payai.network`
   - `DATA_REMOTE_BASE_URL` = `https://raw.githubusercontent.com/viillarroel1961-cmd/latam-x402/main/data`
   - *(Optional sales tracking hook)* `SALES_SHEET_WEBHOOK_URL`, `SALES_SHEET_KEY`, `SALES_SHEET_ID` (Google Sheets via Apps Script) and/or `SALES_WEBHOOK_URL` (Discord or JSON webhook)
3. Enable GitHub Actions workflow (`Sync Market Data`) so `data/*.json` refreshes every 2 hours automatically.
