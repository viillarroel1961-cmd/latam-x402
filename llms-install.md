# Installing latam-x402 MCP Server

Connect AI agents (Claude Desktop, Cursor, Cline, Windsurf, LangChain) to **latam-x402** for 8-country LatAm FX & Binance USDT P2P spreads + anomaly radar, Venezuela BCV FX, Caracas Stock Exchange (BVC) in VES/USD, Multi-exchange Crypto Liquidity & technical signals (RSI/EMA/ATR), and Polymarket prediction markets.

## Option 1: Remote Streamable HTTP MCP (Zero Install — Recommended)

Point any Streamable HTTP MCP client directly to our self-hosted endpoint:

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

- **3 free tools work out of the box** (no key or wallet): `get_api_health`, `get_latam_fx_sample`, `get_bcv_sample`.
- **10 paid tools** unlock immediately when you pass a prepaid `X-API-Key` header (no wallet needed) or `PAYMENT-SIGNATURE` via x402 v2.

## Option 2: Local STDIO MCP (Prepaid API Key or Auto-pay x402 Base USDC)

1. Clone and install:
```bash
git clone https://github.com/viillarroel1961-cmd/latam-x402.git
cd latam-x402
npm install
```

2. Add to your MCP client config (`claude_desktop_config.json`, Cursor `.cursor/mcp.json`, or Cline MCP settings):

```json
{
  "mcpServers": {
    "latam-x402": {
      "command": "npx",
      "args": ["tsx", "/ABSOLUTE/PATH/TO/latam-x402/mcp/server.ts"],
      "env": {
        "LATAM_X402_URL": "https://latam-x402.vercel.app",
        "LATAM_X402_API_KEY": "OPTIONAL_PREPAID_API_KEY",
        "EVM_PRIVATE_KEY": "0xOPTIONAL_BASE_USDC_AGENT_WALLET_PRIVATE_KEY"
      }
    }
  }
}
```

- If `LATAM_X402_API_KEY` is set, paid tools authenticate via `X-API-Key` without on-chain signing.
- Otherwise, when `EVM_PRIVATE_KEY` is set, paid tools (`$0.005`–`$0.015` USDC via PayAI) automatically sign gasless EIP-3009 x402 payments.
