import { createPublicClient, formatUnits, http, keccak256, toBytes, zeroAddress, type Address } from "viem";
import { baseSepolia } from "viem/chains";
import { getSql } from "@/lib/db";
import { BASE_RPC } from "./chain";
import { lastPrice, loadMarket } from "./market.server";
import { STOCK_VAULT_ABI, TEST_STOCK_ABI, TEST_STOCK_FACTORY_ABI } from "./test-stock-bytecode";
import { STOCK_VAULT, TEST_STOCK_FACTORY, factoryTicker } from "./test-stocks";
import type { ClubHoldings, ClubVault, HoldingsSnapshot, VaultBuy, VaultStock } from "./holdings";

let cache: { at: number; data: HoldingsSnapshot } | null = null;
const tokenCache = new Map<string, { address: Address; symbol: string }>();

/** Finds the test token for a stock in the factory. */
async function tokenFor(underlying: string): Promise<{ address: Address; symbol: string } | null> {
  const hit = tokenCache.get(underlying);
  if (hit) return hit;
  let address: Address | null = null;
  if (TEST_STOCK_FACTORY) {
    const found = await client
      .readContract({ address: TEST_STOCK_FACTORY as Address, abi: TEST_STOCK_FACTORY_ABI, functionName: "tokenFor", args: [underlying] })
      .catch(() => zeroAddress);
    if (found !== zeroAddress) address = found;
  }
  if (!address) return null;
  const symbol = await client
    .readContract({ address, abi: TEST_STOCK_ABI, functionName: "symbol" })
    .catch(() => `t${underlying}c`);
  const token = { address, symbol: String(symbol) };
  tokenCache.set(underlying, token);
  return token;
}

const client = createPublicClient({ chain: baseSepolia, transport: http(BASE_RPC), batch: { multicall: true } });

const usdcNum = (n: bigint) => Number(formatUnits(n, 6));

/** One club's stock vault: USDC, stock it bought, each member's vault shares and recent buy votes. */
async function loadVault(ticker: string, memberAddresses: Address[], priceOf: (underlying: string) => Promise<number | null>): Promise<ClubVault | null> {
  if (!STOCK_VAULT) return null;
  const vault = STOCK_VAULT as Address;
  const id = keccak256(toBytes(ticker));
  const read = <T,>(functionName: string, args: readonly unknown[]) =>
    client.readContract({ address: vault, abi: STOCK_VAULT_ABI, functionName: functionName as never, args: args as never }) as Promise<T>;
  const [total, usdc, cost, tokens, count] = await Promise.all([
    read<bigint>("totalShares", [id]),
    read<bigint>("usdcOf", [id]),
    read<bigint>("costOf", [id]),
    read<readonly Address[]>("stocks", [id]),
    read<bigint>("buyCount", [id]),
  ]);
  const stocks: VaultStock[] = await Promise.all(
    tokens.map(async (token) => {
      const [raw, symbol, underlying] = await Promise.all([
        read<bigint>("stockOf", [id, token]),
        client.readContract({ address: token, abi: TEST_STOCK_ABI, functionName: "symbol" }),
        client.readContract({ address: token, abi: TEST_STOCK_ABI, functionName: "underlying" }),
      ]);
      const ui = await client.readContract({ address: token, abi: TEST_STOCK_ABI, functionName: "toUIAmount", args: [raw] });
      const shares = Number(formatUnits(ui, 18));
      const price = await priceOf(String(underlying));
      return { token, symbol: String(symbol), underlying: String(underlying), shares, price, value: price == null ? null : shares * price };
    }),
  );
  const members = (
    await Promise.all(
      memberAddresses.map(async (address) => {
        const [shares, lockedUntil] = await Promise.all([read<bigint>("sharesOf", [id, address]), read<bigint>("lockedUntil", [id, address])]);
        return { address, shares: usdcNum(shares), lockedUntil: Number(lockedUntil) };
      }),
    )
  )
    .filter((row) => row.shares > 0)
    .sort((a, b) => b.shares - a.shares);
  const n = Number(count);
  const ids = Array.from({ length: Math.min(n, 10) }, (_, i) => n - 1 - i);
  const buys: VaultBuy[] = await Promise.all(
    ids.map(async (buyId) => {
      const [b, passed] = await Promise.all([
        read<readonly [Address, bigint, boolean, bigint, bigint, bigint, bigint, bigint, string]>("getBuy", [id, BigInt(buyId)]),
        read<boolean>("passed", [id, BigInt(buyId)]),
      ]);
      return {
        id: buyId,
        author: b[0],
        closesAt: Number(b[1]),
        executed: b[2],
        usdc: usdcNum(b[3]),
        shares: Number(formatUnits(b[4], 18)),
        weightTotal: usdcNum(b[5]),
        yes: usdcNum(b[6]),
        no: usdcNum(b[7]),
        underlying: b[8],
        passed,
      };
    }),
  );
  const stockValue = stocks.reduce((sum, row) => sum + (row.value ?? 0), 0);
  return { totalShares: usdcNum(total), usdc: usdcNum(usdc), cost: usdcNum(cost), stocks, value: usdcNum(usdc) + stockValue, members, buys };
}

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
  const priceOf = async (underlying: string): Promise<number | null> => {
    const nav = market?.tokens.find((item) => item.ticker === underlying && item.nav != null && !item.stale);
    return nav?.nav ?? (await lastPrice(underlying));
  };
  for (const club of clubs) {
    const underlying = factoryTicker(club.stock_symbol);
    const memberAddresses = members.filter((row) => row.ticker === club.ticker).map((row) => row.address as Address);
    const vault = await loadVault(club.ticker, memberAddresses, priceOf).catch(() => null);
    const token = underlying ? await tokenFor(underlying) : null;
    if (!underlying || !token) {
      // No test token yet, but the vault still needs a live price to propose a buy.
      const nav = underlying ? market?.tokens.find((item) => item.ticker === underlying && item.nav != null && !item.stale) : null;
      const price = nav?.nav ?? (underlying ? await lastPrice(underlying) : null);
      out.push({
        ticker: club.ticker,
        token: null,
        underlying,
        price,
        priceSource: nav ? "nav" : price == null ? null : "market",
        holders: [],
        totalShares: 0,
        value: null,
        vault,
      });
      continue;
    }
    const addresses = members.filter((row) => row.ticker === club.ticker).map((row) => row.address as Address);
    const balances = await Promise.all(
      addresses.map((address) =>
        client
          .readContract({ address: token.address, abi: TEST_STOCK_ABI, functionName: "balanceOfUI", args: [address] })
          .catch(() => 0n),
      ),
    );
    const holders = addresses
      .map((address, index) => ({ address, shares: Number(formatUnits(balances[index] ?? 0n, 18)) }))
      .filter((row) => row.shares > 0)
      .sort((a, b) => b.shares - a.shares);
    const totalShares = holders.reduce((sum, row) => sum + row.shares, 0);

    const nav = market?.tokens.find((item) => item.ticker === underlying && item.nav != null && !item.stale);
    let price: number | null = nav?.nav ?? null;
    let priceSource: ClubHoldings["priceSource"] = nav ? "nav" : null;
    if (price == null) {
      price = await lastPrice(underlying);
      priceSource = price == null ? null : "market";
    }
    out.push({
      ticker: club.ticker,
      token: { symbol: token.symbol, address: token.address, underlying },
      underlying,
      price,
      priceSource,
      holders,
      totalShares,
      value: price == null ? null : totalShares * price,
      vault,
    });
  }
  const data: HoldingsSnapshot = { clubs: out, at: new Date().toISOString(), vault: STOCK_VAULT };
  cache = { at: Date.now(), data };
  return data;
}

/** Lets the page re-read Base after a claim, at most every 2 seconds per server instance. */
export function clearHoldingsCache(): void {
  if (cache && Date.now() - cache.at > 2_000) cache = null;
}
