# StockClub

Your community. Your ticker. Your treasury.

StockClub gives every stock a club. Create a club for any ticker, rally people around it, post research, run challenges, keep a shared treasury in test USDC, and get live news pushed to your Telegram or Discord.

**Live:** https://stockclub-eta.vercel.app

> **Testnet only.** Everything runs on Base Sepolia. Test USDC and test stock shares have no value, and nothing here uses real money.

---

## What you can do

### Create a club
- Pair it with any stock, ETF, index or crypto that Yahoo Finance knows (NVDA, VOO, ^GSPC, BTC-USD…).
- Choose the name, ticker (up to 5 letters), description and rules.
- Add your Telegram, X and Discord links.
- Choose free membership or a collectible membership pass.
- Set the payout split between members, club ops and the founder, plus an optional ops wallet.
- Pick a cover image or upload your own.

Creating a club is a single wallet approval.

### Inside a club
- **Overview and Feed:** posts, cheers, live price and the latest headlines.
- **Holdings:** members claim 5 free test shares of the club's stock (once an hour per wallet). They sit in each member's own wallet; the club pools nothing. Value uses the Coinbase NAV when it is fresh, otherwise the last market price. If nobody has claimed that stock before, the same transaction creates its test token.
- **Treasury and Governance:** members add test USDC to the club vault. Money leaves only after a member vote.
- **Challenges, Members and Leaderboard:** rank clubs by activity score or by members' test holdings.

### News to Telegram and Discord
The club creator links a Telegram group or a Discord channel with a 6-digit code, then chooses:
- **How often:** every 5 to 240 minutes.
- **What gets sent:** headlines and the last move, headlines only, last move only, gains only, or losses only.

### Stocks on Base
The home page shows Coinbase's tokenized stocks on Base with a fresh NAV (prices only; nothing is bought). Stocks that already have a club are listed first.

---

## Contracts (Base Sepolia)

| Contract | Address |
|---|---|
| StockClub registry (clubs, vaults, votes) | `0xb3449DfdF07BA1caBD62aF17db49670D08a12d7d` |
| TestStockFactory (test tokens for any stock) | `0xddea6612c05452f2778a6dcc1760f04c4d3e6622` |
| Test USDC | `0x036CbD53842c5426634e7929541eC2318f3dCF7e` |

Test stock tokens already created and registered in the factory:

| Token | Stock | Address |
|---|---|---|
| tNVDAc | NVDA | `0xe6b1a554d928e1a86bf5e117949584c735694af6` |
| tAAPLc | AAPL | `0x98c69371fab7186d53f895491653603906c73242` |
| tTSLAc | TSLA | `0x139072761587bc378763fb32a6202526f7d3e867` |
| tGOOGLc | GOOGL | `0x253ccbcab3e4f1ce9746bc09fb3a75d61c3b6b27` |
| tMETAc | META | `0x838ad9af6caca287f02e1810968aeb2f39299d9c` |
| tAMZNc | AMZN | `0x56d6a678929821577638132d5fd4fe001af319a4` |
| tMSFTc | MSFT | `0x788c20acfc320d0f6ce4ef875fdfc364502868a0` |
| tCOINc | COIN | `0x59820448d74b607dbef60c8f439398eb59fde48f` |
| tETH-USDc | ETH-USD | `0x1B3e5710021292D178b071e5f6f702aC294eE0A5` |
| tSOL-USDc | SOL-USD | `0xc2a757a47BE0135E816baABA86955Ff95466F29F` |

Any other stock gets its token from the factory on its first claim.

### TestStock
`contracts/TestStock.sol` is a test-only ERC-20 that copies the part of Coinbase's B20 stock tokens that apps must handle: a WAD multiplier (`uiMultiplier`, 1e18 = 1.0) that turns raw balances into shares, so dividends and splits change share counts without changing balances. Read share counts with `balanceOfUI`. The factory owner can change the multiplier to simulate a dividend or split.

---

## Stack

- **App:** TanStack Start (React 19), deployed on Vercel.
- **Data:** Postgres. Clubs, posts, members, votes and bot links are stored server-side; migrations live in `migrations/`.
- **Chain:** Base Sepolia through viem. Wallet sign-in, club creation, deposits, votes and payouts go through the StockClub contract.
- **Prices and news:** Yahoo Finance quotes and headlines; Coinbase's public tokenized-stock API for NAV.
- **News schedule:** a Supabase `pg_cron` job calls `/api/telegram-poll` every 5 minutes. Each club is only posted to once its own interval has passed, and calls without a token run at most once a minute. A GitHub Action (`.github/workflows/news-poll.yml`) can call it too, proving itself with a GitHub-signed token.

### API routes

| Route | What it does |
|---|---|
| `/api/world` | Clubs, members, posts, votes and the signed-in wallet's state |
| `/api/market` | Index and stock quotes plus Coinbase stock NAVs |
| `/api/holdings` | Each member's test-stock balance and its value |
| `/api/news` | Price and headlines for one stock |
| `/api/search` | Stock search |
| `/api/telegram`, `/api/discord` | Bot webhooks (linking with `/link` codes) |
| `/api/telegram-poll` | Sends due news to linked groups and channels |

### Environment variables (Vercel)

| Name | Needed | What it's for |
|---|---|---|
| `DATABASE_URL` | Yes | Postgres connection |
| `TELEGRAM_BOT_TOKEN` | For Telegram | Sends news and link replies |
| `TELEGRAM_WEBHOOK_SECRET` | Recommended | Rejects fake Telegram webhook calls |
| `DISCORD_BOT_TOKEN`, `DISCORD_PUBLIC_KEY`, `DISCORD_CLIENT_ID` | For Discord | Can also be stored in the `bot_config` table |
| `CRON_SECRET` | Optional | Lets a scheduler skip the one-minute cooldown with `Authorization: Bearer <secret>` |

---

## Development

```
npm install
npm run dev          # http://localhost:8080
npm run typecheck
npm run lint
npm run build        # also runs database migrations
```

Without `DATABASE_URL`, the app uses a local PGlite database.

### Contracts

```
npm run compile:club      # after editing contracts/StockClub.sol
npm run compile:stock     # after editing contracts/TestStock.sol (token and factory)
npm run deploy:stocks     # deploys any token in src/lib/stockclub/test-stocks.ts without an address
npm run deploy:factory    # deploys TestStockFactory if none is set, and registers the tokens above
```

Deploy scripts read `.deploy/devnet.json` (`{ "privateKey": "0x..." }`, git-ignored) and need Base Sepolia ETH. They write addresses back into `src/lib/stockclub/test-stocks.ts`; commit that file and redeploy the site. Run them with `NODE_USE_ENV_PROXY=1` if you're behind a proxy.

---

## The future: StockClub on mainnet

Today the test tokens stand in for real stocks. The plan is for clubs on Base mainnet to hold **real tokenized stocks**: Coinbase's B20 stock tokens (NVDAc, AAPLc, TSLAc, METAc and many more), which are backed 1:1 by real shares and trade 24/7 on Base DEXs such as Aerodrome and Uniswap. Everything below is planned, not built, and depends on the legal review at the end.

### Where it's going

1. **Clubs buy real stock by vote.** A new proposal type: "buy $X of NVDAc". When members pass it, the club contract swaps its USDC for the stock token on a Base DEX, with a minimum price checked against the Chainlink feed, and refuses to trade on a stale price when markets are closed.
2. **Member share tokens.** Each deposit mints the member a club share token sized to what they put in. Votes are weighted by those shares instead of one wallet one vote, and members can redeem their slice of the club's stock and USDC.
3. **Real treasury value.** The treasury shows actual on-chain stock balances times the live NAV, with the multiplier applied so share counts are always right.
4. **Dividends that grow on their own.** Coinbase pays dividends by raising each token's multiplier, so a club's share count grows with no cash to hand out. Clubs will show it: "your club's NVDA grew from dividends".
5. **Leaderboard by real returns.** Clubs ranked by how their actual portfolios perform, not just by activity.
6. **Everything else stays.** Posts, challenges, news bots and per-club settings carry over unchanged.

### How we get there

| Phase | What happens |
|---|---|
| **1. Testnet (now)** | Test stock tokens with the same multiplier behaviour as Coinbase's, live NAV and prices, member holdings, news bots. |
| **2. Fix the contract** | New club contract with share-weighted votes, members counted when a vote opens, payouts members claim themselves (no gas-heavy loops), plus the server checks below. Then an independent audit. |
| **3. Mainnet beta** | Small deposit caps, an allowlist of eligible users, a short list of stocks, and a kill switch. |
| **4. Open mainnet** | Raise caps and add more stocks once the beta has run cleanly and legal sign-off is in place. |

### Must be done before real money

- **Voting fix:** today free joins plus one-wallet-one-vote lets someone with many wallets vote a treasury to themselves.
- **Payout gas:** splits loop over every member in one transaction and will fail for large clubs.
- **Server checks:** deposit and vote records must confirm the club id and the yes/no choice on-chain.
- **Token transfer rules:** B20 tokens can block addresses. Check `isAuthorized` for the club contract before it holds any stock.
- **Eligibility:** Coinbase's tokenized stocks are offered under Regulation S and are not available to US persons or other restricted jurisdictions. Check each token's prospectus for the full list, and block those users.
- **Legal review:** a pool that buys stocks for its members can count as a collective investment scheme. In Nigeria, the ISA 2025 treats digital assets and investment contracts as securities, and running an unregistered scheme carries penalties. Get a capital-markets lawyer's opinion, and SEC registration if needed, before launch.
