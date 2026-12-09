/**
 * Test stock tokens on Base Sepolia. They have no value and no backing.
 * scripts/deploy-test-stocks.mjs fills in the addresses after it deploys them.
 * `underlying` is the real ticker a club is paired with (Yahoo style, e.g. BRK-B).
 */
/** Creates a test token for any stock on demand. scripts/deploy-test-factory.mjs sets this. */
/** Club stock vaults: deposit USDC, vote to buy stock, cash out. scripts/deploy-vault.mjs sets this. */
export const STOCK_VAULT: string | null = "0x8e00466f4f099bd69315acf6ea9885efb24f2b14";

export const TEST_STOCK_FACTORY: string | null = "0x272105adf3ef1967217b70ca24abb3737e1d9f73";

export type TestStockInfo = {
  underlying: string;
  symbol: string;
  name: string;
  address: string | null;
};

export const TEST_STOCKS: TestStockInfo[] = [
  { underlying: "NVDA", symbol: "tNVDAc", name: "Test NVIDIA", address: "0xe6b1a554d928e1a86bf5e117949584c735694af6" },
  { underlying: "AAPL", symbol: "tAAPLc", name: "Test Apple", address: "0x98c69371fab7186d53f895491653603906c73242" },
  { underlying: "TSLA", symbol: "tTSLAc", name: "Test Tesla", address: "0x139072761587bc378763fb32a6202526f7d3e867" },
  { underlying: "GOOGL", symbol: "tGOOGLc", name: "Test Alphabet", address: "0x253ccbcab3e4f1ce9746bc09fb3a75d61c3b6b27" },
  { underlying: "META", symbol: "tMETAc", name: "Test Meta", address: "0x838ad9af6caca287f02e1810968aeb2f39299d9c" },
  { underlying: "AMZN", symbol: "tAMZNc", name: "Test Amazon", address: "0x56d6a678929821577638132d5fd4fe001af319a4" },
  { underlying: "MSFT", symbol: "tMSFTc", name: "Test Microsoft", address: "0x788c20acfc320d0f6ce4ef875fdfc364502868a0" },
  { underlying: "COIN", symbol: "tCOINc", name: "Test Coinbase", address: "0x59820448d74b607dbef60c8f439398eb59fde48f" },
  { underlying: "ETH-USD", symbol: "tETH-USDc", name: "Test ETH-USD", address: "0x1B3e5710021292D178b071e5f6f702aC294eE0A5" },
  { underlying: "SOL-USD", symbol: "tSOL-USDc", name: "Test SOL-USD", address: "0xc2a757a47BE0135E816baABA86955Ff95466F29F" },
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

/** The ticker key the factory uses, or null if the factory cannot make a token for it. */
export function factoryTicker(stockSymbol: string | null | undefined): string | null {
  if (!stockSymbol) return null;
  const key = normalizeTicker(stockSymbol);
  return /^[A-Z0-9.\-^=]{1,16}$/.test(key) ? key : null;
}
