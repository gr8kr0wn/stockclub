# StockClub

Your community. Your ticker. Your treasury.

Stock clubs on Base Sepolia (testnet). Create a ticker, join it, post, run challenges, and keep a club treasury in test USDC. Live quotes come from Yahoo Finance. Coinbase tokenized-stock NAV is shown for every Coinbase stock token on Base. Nothing here uses real money.

## Try it

- Connect a browser wallet on Base Sepolia and sign in. Nothing moves without a transaction you approve.
- Create a club paired with a stock and open it at `/club/yourticker`.
- Post, run challenges, and check the leaderboard.
- Open **Holdings** on any club paired with a stock and claim 5 free test shares (once an hour). They sit in your own wallet. The club pools nothing.
- Creating a club paired with a stock also creates that stock's test token from your wallet, if it doesn't exist yet. Older clubs get a **Create test token** button instead.

## Test stock tokens

`contracts/TestStock.sol` is a test-only ERC-20 that copies the part of Coinbase B20 stocks apps must handle: a WAD multiplier that turns raw balances into shares, so dividends and splits change share counts without changing balances. It has a public faucet and no value.

```
npm run compile:stock     # after editing the contract
npm run deploy:stocks     # deploys any token in src/lib/stockclub/test-stocks.ts without an address
npm run deploy:factory    # deploys TestStockFactory once and registers the tokens above
```

The deploy uses the same `.deploy/devnet.json` key file as `scripts/deploy-sepolia.mjs` and needs Base Sepolia ETH. It writes the addresses back into `test-stocks.ts`. Commit that file, then redeploy the site.

## Stack

TanStack Start on Vercel with Postgres. Clubs, posts and votes are stored server-side; treasury moves happen in the StockClub contract on Base Sepolia. `/api/holdings` reads each member's test-stock balance from Base Sepolia and values it at the Coinbase NAV or the last market price.
