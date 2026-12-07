import { createPublicClient, formatUnits, http, type Address } from "viem";
import { baseSepolia } from "viem/chains";
import { getSql } from "@/lib/db";
import { BASE_RPC } from "./chain";
import { lastPrice, loadMarket } from "./market.server";
import { TEST_STOCK_ABI } from "./test-stock-bytecode";
import { testStockFor, normalizeTicker } from "./test-stocks";
import type { ClubHoldings, HoldingsSnapshot } from "./holdings";

let cache: { at: number; data: HoldingsSnapshot } | null = null;

const client = createPublicClient({ chain: baseSepolia, transport: http(BASE_RPC), batch: { multicall: true } });

/**
 * Each member's own test-stock balance, read from Base Sepolia.
 * Nothing here is pooled: the club only shows what members hold in their own wallets.
 */
export async function loadHoldings(): Promise<HoldingsSnapshot> {
  if (cache && Date.now() - cache.at < 60_000) return cache.data;
  const sql = await getSql();
  const clubs = await sql<{ ticker: string; stock_symbol: string | null }>`
    select ticker, stock_symbol from clubs where stock_symbol is not null
  `;
  const members = await sql<{ ticker: string; address: string }>`select ticker, address from members`;
  const market = await loadMarket().catch(() => null);

  const out: ClubHoldings[] = [];
  for (const club of clubs) {
    const token = testStockFor(club.stock_symbol);
    if (!token?.address) continue;
    const addresses = members.filter((row) => row.ticker === club.ticker).map((row) => row.address as Address);
    const balances = await Promise.all(
      addresses.map((address) =>
        client
          .readContract({ address: token.address as Address, abi: TEST_STOCK_ABI, functionName: "balanceOfUI", args: [address] })
          .catch(() => 0n),
      ),
    );
    const holders = addresses
      .map((address, index) => ({ address, shares: Number(formatUnits(balances[index] ?? 0n, 18)) }))
      .filter((row) => row.shares > 0)
      .sort((a, b) => b.shares - a.shares);
    const totalShares = holders.reduce((sum, row) => sum + row.shares, 0);

    const underlying = normalizeTicker(club.stock_symbol ?? token.underlying);
    const nav = market?.tokens.find((item) => item.ticker === underlying && item.nav != null && !item.stale);
    let price: number | null = nav?.nav ?? null;
    let priceSource: ClubHoldings["priceSource"] = nav ? "nav" : null;
    if (price == null) {
      price = await lastPrice(underlying);
      priceSource = price == null ? null : "market";
    }
    out.push({
      ticker: club.ticker,
      token: { symbol: token.symbol, address: token.address, underlying: token.underlying },
      price,
      priceSource,
      holders,
      totalShares,
      value: price == null ? null : totalShares * price,
    });
  }
  const data: HoldingsSnapshot = { clubs: out, at: new Date().toISOString() };
  cache = { at: Date.now(), data };
  return data;
}

/** Lets the page re-read Base after a faucet claim, at most every 10 seconds. */
export function clearHoldingsCache(): void {
  if (cache && Date.now() - cache.at > 10_000) cache = null;
}
