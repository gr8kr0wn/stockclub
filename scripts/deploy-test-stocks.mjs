// Deploys one TestStock per entry in src/lib/stockclub/test-stocks.ts to Base Sepolia
// and writes the addresses back into that file. Entries that already have an address are skipped.
// Uses the same key file as deploy-sepolia.mjs: .deploy/devnet.json { "privateKey": "0x..." }
import { readFileSync, writeFileSync } from "node:fs";
import { createPublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { TEST_STOCK_ABI, TEST_STOCK_BYTECODE } from "../src/lib/stockclub/test-stock-bytecode.ts";
import { TEST_STOCKS } from "../src/lib/stockclub/test-stocks.ts";
import { BASE_RPC } from "../src/lib/stockclub/chain.ts";

const keyFile = new URL("../.deploy/devnet.json", import.meta.url);
const secret = JSON.parse(readFileSync(keyFile, "utf8"));
const account = privateKeyToAccount(secret.privateKey);
const publicClient = createPublicClient({ chain: baseSepolia, transport: http(BASE_RPC) });
const wallet = createWalletClient({ account, chain: baseSepolia, transport: http(BASE_RPC) });

const balance = await publicClient.getBalance({ address: account.address });
console.log(JSON.stringify({ address: account.address, wei: balance.toString() }));
if (balance === 0n) {
  console.error("No Base Sepolia ETH yet.");
  process.exit(2);
}

const listPath = new URL("../src/lib/stockclub/test-stocks.ts", import.meta.url);
let list = readFileSync(listPath, "utf8");

for (const stock of TEST_STOCKS) {
  if (stock.address) {
    console.log(`${stock.symbol} already at ${stock.address}`);
    continue;
  }
  const hash = await wallet.deployContract({
    abi: TEST_STOCK_ABI,
    bytecode: TEST_STOCK_BYTECODE,
    args: [stock.name, stock.symbol, stock.underlying, account.address],
    account,
    chain: baseSepolia,
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success" || !receipt.contractAddress) {
    console.error(`Deploy failed for ${stock.symbol}`, hash);
    process.exit(1);
  }
  const address = receipt.contractAddress;
  const pattern = new RegExp(`(symbol: "${stock.symbol}", name: "[^"]*", address: )null`);
  list = list.replace(pattern, `$1"${address}"`);
  writeFileSync(listPath, list);
  console.log(JSON.stringify({ symbol: stock.symbol, address, tx: hash }));
}
