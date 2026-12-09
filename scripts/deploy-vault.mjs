// Deploys a mintable TestStockFactory and the StockVault to Base Sepolia, links them,
// and writes both addresses into src/lib/stockclub/test-stocks.ts.
// Uses .deploy/devnet.json { "privateKey": "0x..." } like the other deploy scripts.
import { readFileSync, writeFileSync } from "node:fs";
import { createPublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { STOCK_VAULT_ABI, STOCK_VAULT_BYTECODE, TEST_STOCK_FACTORY_ABI, TEST_STOCK_FACTORY_BYTECODE } from "../src/lib/stockclub/test-stock-bytecode.ts";
import { BASE_RPC, BASE_USDC } from "../src/lib/stockclub/chain.ts";

const secret = JSON.parse(readFileSync(new URL("../.deploy/devnet.json", import.meta.url), "utf8"));
const account = privateKeyToAccount(secret.privateKey);
const pub = createPublicClient({ chain: baseSepolia, transport: http(BASE_RPC) });
const wallet = createWalletClient({ account, chain: baseSepolia, transport: http(BASE_RPC) });

async function deploy(abi, bytecode, args) {
  const hash = await wallet.deployContract({ abi, bytecode, args, account, chain: baseSepolia });
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success" || !receipt.contractAddress) throw new Error(`deploy failed ${hash}`);
  return receipt.contractAddress;
}

const factory = await deploy(TEST_STOCK_FACTORY_ABI, TEST_STOCK_FACTORY_BYTECODE, []);
console.log(JSON.stringify({ factory }));
const vault = await deploy(STOCK_VAULT_ABI, STOCK_VAULT_BYTECODE, [BASE_USDC, factory]);
console.log(JSON.stringify({ vault }));
const hash = await wallet.writeContract({ address: factory, abi: TEST_STOCK_FACTORY_ABI, functionName: "setVault", args: [vault], account, chain: baseSepolia });
const receipt = await pub.waitForTransactionReceipt({ hash });
console.log(JSON.stringify({ setVault: receipt.status }));

const listPath = new URL("../src/lib/stockclub/test-stocks.ts", import.meta.url);
const list = readFileSync(listPath, "utf8")
  .replace(/export const TEST_STOCK_FACTORY: string \| null = .*?;/, `export const TEST_STOCK_FACTORY: string | null = "${factory}";`)
  .replace(/export const STOCK_VAULT: string \| null = .*?;/, `export const STOCK_VAULT: string | null = "${vault}";`);
writeFileSync(listPath, list);
