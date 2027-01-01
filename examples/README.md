# latam-x402 Runnable Examples

Zero-dependency Node.js (>=20) scripts demonstrating real workflows with **latam-x402** using either:
- **Free live demos** (`--demo`, no wallet or key required)
- **Prepaid API Key** (`LATAM_X402_API_KEY`, works in HTTP and Remote MCP without a crypto wallet)
- **x402 v2** (Base or Solana USDC via `@x402/fetch`)

## 1. LatAm Treasury FX Guard
Checks official vs. USDT P2P divergence and anomaly score before releasing a cross-border payout:

```bash
# Free live demo (VE & AR)
node examples/treasury-fx-guard.mjs --demo --country VE --usd 10000

# Full 8 countries with Prepaid API Key
LATAM_X402_API_KEY=your_key node examples/treasury-fx-guard.mjs --country AR --usd 25000
```

## 2. Remittance & Pricing Quote
Compares recipient payout at official FX vs. Binance USDT P2P with provenance evidence:

```bash
node examples/remittance-quote.mjs --demo --usd 500 --fee-pct 1.5
LATAM_X402_API_KEY=your_key node examples/remittance-quote.mjs --usd 500
```

## 3. Cross-Market Research Briefing (BVC + Crypto Liquidity)
Combines Caracas Stock Exchange (BVC) equities in USD with multi-exchange crypto derivatives liquidity & technical signals:

```bash
node examples/research-bvc-crypto.mjs --demo
LATAM_X402_API_KEY=your_key node examples/research-bvc-crypto.mjs
```

## Request a Prepaid or Trial API Key
Email `viillarroel1961@gmail.com` with subject `latam-x402 Prepaid API Key Request` (payable in USDC/USDT on Base, Solana, or TRC20; trial keys available for evaluation).
Verify any key without consuming quota:

```bash
curl -s -H "X-API-Key: your_key" https://latam-x402.vercel.app/api/key/status
```
