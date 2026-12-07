/**
 * Test stock tokens on Base Sepolia. They have no value and no backing.
 * scripts/deploy-test-stocks.mjs fills in the addresses after it deploys them.
 * `underlying` is the real ticker a club is paired with (Yahoo style, e.g. BRK-B).
 */
export type TestStockInfo = {
  underlying: string;
  symbol: string;
  name: string;
  address: string | null;
};

export const TEST_STOCKS: TestStockInfo[] = [
  { underlying: "NVDA", symbol: "tNVDAc", name: "Test NVIDIA", address: null },
  { underlying: "AAPL", symbol: "tAAPLc", name: "Test Apple", address: null },
  { underlying: "TSLA", symbol: "tTSLAc", name: "Test Tesla", address: null },
  { underlying: "GOOGL", symbol: "tGOOGLc", name: "Test Alphabet", address: null },
  { underlying: "META", symbol: "tMETAc", name: "Test Meta", address: null },
  { underlying: "AMZN", symbol: "tAMZNc", name: "Test Amazon", address: null },
  { underlying: "MSFT", symbol: "tMSFTc", name: "Test Microsoft", address: null },
  { underlying: "COIN", symbol: "tCOINc", name: "Test Coinbase", address: null },
];

/** Yahoo uses BRK-B, Coinbase uses BRK.B. Compare them the same way. */
export function normalizeTicker(symbol: string): string {
  return symbol.trim().toUpperCase().replace(/\./g, "-");
}

export function testStockFor(stockSymbol: string | null | undefined): TestStockInfo | null {
  if (!stockSymbol) return null;
  const key = normalizeTicker(stockSymbol);
  return TEST_STOCKS.find((item) => item.underlying === key && item.address) ?? null;
}
