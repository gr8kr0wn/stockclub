// Deploys TestStockFactory to Base Sepolia, registers every token already listed in
// src/lib/stockclub/test-stocks.ts, and writes the factory address into that file.
// Uses .deploy/devnet.json { "privateKey": "0x..." } like the other deploy scripts.
import { readFileSync, writeFileSync } from "node:fs";
import { createPublicClient, createWalletClient, http, zeroAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { TEST_STOCK_FACTORY_ABI, TEST_STOCK_FACTORY_BYTECODE } from "../src/lib/stockclub/test-stock-bytecode.ts";
import { TEST_STOCK_FACTORY, TEST_STOCKS } from "../src/lib/stockclub/test-stocks.ts";
import { BASE_RPC } from "../src/lib/stockclub/chain.ts";

const secret = JSON.parse(readFileSync(new URL("../.deploy/devnet.json", import.meta.url), "utf8"));
const account = privateKeyToAccount(secret.privateKey);
const publicClient = createPublicClient({ chain: baseSepolia, transport: http(BASE_RPC) });
const wallet = createWalletClient({ account, chain: baseSepolia, transport: http(BASE_RPC) });

let factory = TEST_STOCK_FACTORY;
if (!factory) {
  const hash = await wallet.deployContract({ abi: TEST_STOCK_FACTORY_ABI, bytecode: TEST_STOCK_FACTORY_BYTECODE, account, chain: baseSepolia });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success" || !receipt.contractAddress) {
    console.error("Factory deploy failed", hash);
    process.exit(1);
  }
  factory = receipt.contractAddress;
  const listPath = new URL("../src/lib/stockclub/test-stocks.ts", import.meta.url);
  const list = readFileSync(listPath, "utf8").replace(
    /export const TEST_STOCK_FACTORY: string \| null = .*?;/,
    `export const TEST_STOCK_FACTORY: string | null = "${factory}";`,
  );
  writeFileSync(listPath, list);
  console.log(JSON.stringify({ factory, tx: hash }));
}

for (const stock of TEST_STOCKS) {
  if (!stock.address) continue;
  const existing = await publicClient.readContract({ address: factory, abi: TEST_STOCK_FACTORY_ABI, functionName: "tokenFor", args: [stock.underlying] });
  if (existing !== zeroAddress) {
    console.log(`${stock.underlying} already registered`);
    continue;
  }
  const hash = await wallet.writeContract({ address: factory, abi: TEST_STOCK_FACTORY_ABI, functionName: "register", args: [stock.underlying, stock.address], account, chain: baseSepolia });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  console.log(JSON.stringify({ registered: stock.underlying, ok: receipt.status === "success" }));
}
