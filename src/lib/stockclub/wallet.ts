import {
  createPublicClient,
  createWalletClient,
  custom,
  encodeFunctionData,
  http,
  keccak256,
  toBytes,
  zeroAddress,
  type Address,
  type Hex,
} from "viem";
import { baseSepolia } from "viem/chains";
import { CLUB_ABI, CLUB_BYTECODE } from "./club-bytecode";
import { STOCK_VAULT_ABI, TEST_STOCK_ABI, TEST_STOCK_FACTORY_ABI } from "./test-stock-bytecode";
import { STOCK_VAULT, TEST_STOCK_FACTORY } from "./test-stocks";
import { BUILDER_SUFFIX } from "./builder-code";
import { BASE_CHAIN_HEX, BASE_EXPLORER, BASE_NAME, BASE_RPC, BASE_USDC } from "./chain";

type Provider = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  isCoinbaseWallet?: boolean;
  isMetaMask?: boolean;
  providers?: Provider[];
};

const USDC_ABI = [
  {
    type: "function",
    name: "approve",
    stateMutability: "nonpayable",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ type: "bool" }],
  },
] as const;

function injected(): Provider | null {
  if (typeof window === "undefined") return null;
  const eth = (window as Window & { ethereum?: Provider }).ethereum;
  return eth ?? null;
}

export function pickProvider(kind: "browser" | "coinbase"): Provider | null {
  const eth = injected();
  if (!eth) return null;
  const list = eth.providers?.length ? eth.providers : [eth];
  if (kind === "coinbase") return list.find((item) => item.isCoinbaseWallet) ?? null;
  return list.find((item) => item.isMetaMask) ?? eth;
}

async function onBase(provider: Provider): Promise<void> {
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: BASE_CHAIN_HEX }] });
  } catch (error) {
    const code = (error as { code?: number }).code;
    if (code !== 4902) throw error;
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: BASE_CHAIN_HEX,
          chainName: BASE_NAME,
          nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
          rpcUrls: [BASE_RPC],
          blockExplorerUrls: [BASE_EXPLORER],
        },
      ],
    });
  }
}

export async function connectAccount(kind: "browser" | "coinbase"): Promise<{ provider: Provider; address: Address }> {
  const provider = pickProvider(kind);
  if (!provider) {
    throw new Error(kind === "coinbase" ? "Coinbase Wallet is not installed in this browser." : "No browser wallet found.");
  }
  await onBase(provider);
  const accounts = (await provider.request({ method: "eth_requestAccounts" })) as string[];
  const address = accounts[0];
  if (!address) throw new Error("The wallet did not share an address.");
  return { provider, address: address as Address };
}

export async function signIn(provider: Provider, address: Address, message: string): Promise<Hex> {
  const client = createWalletClient({ account: address, chain: baseSepolia, transport: custom(provider), dataSuffix: BUILDER_SUFFIX });
  return client.signMessage({ account: address, message });
}

export async function deployTreasury(provider: Provider, address: Address): Promise<Hex> {
  const client = createWalletClient({ account: address, chain: baseSepolia, transport: custom(provider), dataSuffix: BUILDER_SUFFIX });
  return client.deployContract({
    abi: CLUB_ABI,
    bytecode: CLUB_BYTECODE,
    args: [BASE_USDC],
    account: address,
    chain: baseSepolia,
  });
}

export async function depositUsdc(
  provider: Provider,
  address: Address,
  registry: Address,
  ticker: string,
  dollars: number,
): Promise<Hex> {
  const client = createWalletClient({ account: address, chain: baseSepolia, transport: custom(provider), dataSuffix: BUILDER_SUFFIX });
  const units = BigInt(dollars) * 1_000_000n;
  const clubId = keccak256(toBytes(ticker));
  const approve = encodeFunctionData({
    abi: USDC_ABI,
    functionName: "approve",
    args: [registry, units],
  });
  await client.sendTransaction({ account: address, chain: baseSepolia, to: BASE_USDC, data: approve });
  const deposit = encodeFunctionData({
    abi: CLUB_ABI,
    functionName: "deposit",
    args: [clubId, units],
  });
  return client.sendTransaction({ account: address, chain: baseSepolia, to: registry, data: deposit });
}

function clubClient(provider: Provider, address: Address) {
  return createWalletClient({ account: address, chain: baseSepolia, transport: custom(provider), dataSuffix: BUILDER_SUFFIX });
}

const reader = () => createPublicClient({ chain: baseSepolia, transport: http(BASE_RPC) });

async function clubCall(provider: Provider, address: Address, registry: Address, functionName: "createClub" | "join" | "mint" | "proposeSpend" | "proposeSplit" | "vote" | "execute" | "claim", args: readonly unknown[]) {
  const data = encodeFunctionData({ abi: CLUB_ABI, functionName, args: args as never });
  const client = clubClient(provider, address);
  return client.sendTransaction({ account: address, chain: baseSepolia, to: registry, data });
}

/** Make sure this wallet is a member on the new treasury. The creator registers the club. */
export async function ensureMember(
  provider: Provider,
  address: Address,
  registry: Address,
  ticker: string,
  collectible: boolean,
  founder: string,
  split: { members: number; ops: number; founder: number },
  opsAddress: string | null,
): Promise<void> {
  const id = keccak256(toBytes(ticker));
  const onChainFounder = await reader().readContract({
    address: registry,
    abi: CLUB_ABI,
    functionName: "founderOf",
    args: [id],
  });
  if (onChainFounder === zeroAddress) {
    if (address.toLowerCase() !== founder.toLowerCase()) {
      throw new Error("The club creator has to open a payout before anyone else can.");
    }
    const hash = await clubCall(provider, address, registry, "createClub", [
      ticker,
      collectible,
      split.members,
      split.ops,
      split.founder,
      (opsAddress || founder) as Address,
    ]);
    await reader().waitForTransactionReceipt({ hash });
    return;
  }
  const member = await reader().readContract({
    address: registry,
    abi: CLUB_ABI,
    functionName: "isMember",
    args: [id, address],
  });
  if (member) return;
  const hash = await clubCall(provider, address, registry, collectible ? "mint" : "join", [id]);
  await reader().waitForTransactionReceipt({ hash });
}

export async function proposeSpend(
  provider: Provider,
  address: Address,
  registry: Address,
  ticker: string,
  recipient: Address,
  dollars: number,
  closesAt: number,
): Promise<{ hash: Hex; chainId: number }> {
  const id = keccak256(toBytes(ticker));
  const hash = await clubCall(provider, address, registry, "proposeSpend", [id, recipient, BigInt(dollars) * 1_000_000n, BigInt(closesAt)]);
  const receipt = await reader().waitForTransactionReceipt({ hash });
  const topic = keccak256(toBytes("Proposed(bytes32,uint256,address)"));
  const log = receipt.logs.find((item) => item.topics[0]?.toLowerCase() === topic.toLowerCase());
  if (!log?.topics[2]) throw new Error("Base did not return the payout id.");
  return { hash, chainId: Number(BigInt(log.topics[2])) };
}

export async function proposeSplit(
  provider: Provider,
  address: Address,
  registry: Address,
  ticker: string,
  dollars: number,
  closesAt: number,
): Promise<{ hash: Hex; chainId: number }> {
  const id = keccak256(toBytes(ticker));
  const hash = await clubCall(provider, address, registry, "proposeSplit", [id, BigInt(dollars) * 1_000_000n, BigInt(closesAt)]);
  const receipt = await reader().waitForTransactionReceipt({ hash });
  const topic = keccak256(toBytes("Proposed(bytes32,uint256,address)"));
  const log = receipt.logs.find((item) => item.topics[0]?.toLowerCase() === topic.toLowerCase());
  if (!log?.topics[2]) throw new Error("Base did not return the payout id.");
  return { hash, chainId: Number(BigInt(log.topics[2])) };
}

export async function claimShare(provider: Provider, address: Address, registry: Address, ticker: string): Promise<Hex> {
  const id = keccak256(toBytes(ticker));
  return clubCall(provider, address, registry, "claim", [id]);
}

export async function voteSpend(
  provider: Provider,
  address: Address,
  registry: Address,
  ticker: string,
  chainId: number,
  yes: boolean,
): Promise<Hex> {
  const id = keccak256(toBytes(ticker));
  return clubCall(provider, address, registry, "vote", [id, BigInt(chainId), yes]);
}

export async function executeSpend(
  provider: Provider,
  address: Address,
  registry: Address,
  ticker: string,
  chainId: number,
): Promise<Hex> {
  const id = keccak256(toBytes(ticker));
  return clubCall(provider, address, registry, "execute", [id, BigInt(chainId)]);
}

/** Take 5 free test shares from a TestStock faucet on Base Sepolia. Waits for the block. */
export async function claimTestShares(provider: Provider, address: Address, token: Address): Promise<Hex> {
  const data = encodeFunctionData({ abi: TEST_STOCK_ABI, functionName: "faucet", args: [] });
  const hash = await clubClient(provider, address).sendTransaction({ account: address, chain: baseSepolia, to: token, data });
  const receipt = await reader().waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error("The faucet refused. Each wallet can claim once an hour.");
  return hash;
}

/**
 * One transaction for a stock with no test token yet: the factory creates it and gives this wallet 5 test shares.
 */
export async function claimNewStock(provider: Provider, address: Address, underlying: string): Promise<Hex> {
  if (!TEST_STOCK_FACTORY) throw new Error("Test tokens are not set up yet.");
  const data = encodeFunctionData({ abi: TEST_STOCK_FACTORY_ABI, functionName: "claim", args: [underlying] });
  const hash = await clubClient(provider, address).sendTransaction({ account: address, chain: baseSepolia, to: TEST_STOCK_FACTORY as Address, data });
  const receipt = await reader().waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error("The claim failed. Each wallet can claim once an hour.");
  return hash;
}

export type VaultOp =
  | { kind: "deposit"; ticker: string; dollars: number }
  | { kind: "propose"; ticker: string; underlying: string; dollars: number; shares: number; minutes: number }
  | { kind: "vote"; ticker: string; buyId: number; yes: boolean }
  | { kind: "execute"; ticker: string; buyId: number }
  | { kind: "cashOut"; ticker: string };

const ERC20_READ = [
  { type: "function", name: "allowance", stateMutability: "view", inputs: [{ type: "address" }, { type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "uint256" }] },
] as const;

/** Runs one stock-vault action and waits for Base Sepolia to confirm it. */
export async function runVault(provider: Provider, address: Address, op: VaultOp): Promise<Hex> {
  if (!STOCK_VAULT) throw new Error("The stock vault is not deployed yet.");
  const vault = STOCK_VAULT as Address;
  const id = keccak256(toBytes(op.ticker));
  const client = clubClient(provider, address);
  const chain = reader();
  const send = async (to: Address, data: Hex) => {
    const hash = await client.sendTransaction({ account: address, chain: baseSepolia, to, data });
    const receipt = await chain.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error("Base Sepolia rejected the transaction.");
    return hash;
  };
  const call = (functionName: string, args: readonly unknown[]) =>
    send(vault, encodeFunctionData({ abi: STOCK_VAULT_ABI, functionName: functionName as never, args: args as never }));

  switch (op.kind) {
    case "deposit": {
      const units = BigInt(Math.round(op.dollars * 1_000_000));
      if (units <= 0n) throw new Error("Enter an amount.");
      const have = await chain.readContract({ address: BASE_USDC as Address, abi: ERC20_READ, functionName: "balanceOf", args: [address] });
      if (have < units) throw new Error("Not enough test USDC in this wallet. Get some from the Circle faucet.");
      const allowed = await chain.readContract({ address: BASE_USDC as Address, abi: ERC20_READ, functionName: "allowance", args: [address, vault] });
      if (allowed < units) {
        await send(BASE_USDC as Address, encodeFunctionData({ abi: USDC_ABI, functionName: "approve", args: [vault, units] }));
      }
      return call("deposit", [id, units]);
    }
    case "propose": {
      const usdc = BigInt(Math.round(op.dollars * 1_000_000));
      const shares = BigInt(Math.floor(op.shares * 1e6)) * 10n ** 12n;
      if (usdc <= 0n || shares <= 0n) throw new Error("Enter an amount.");
      const closesAt = BigInt(Math.floor(Date.now() / 1000) + Math.max(6, op.minutes) * 60);
      return call("proposeBuy", [id, op.underlying, usdc, shares, closesAt]);
    }
    case "vote":
      return call("vote", [id, BigInt(op.buyId), op.yes]);
    case "execute":
      return call("execute", [id, BigInt(op.buyId)]);
    case "cashOut": {
      const mine = await chain.readContract({ address: vault, abi: STOCK_VAULT_ABI, functionName: "sharesOf", args: [id, address] });
      if (mine <= 0n) throw new Error("You have nothing in this vault.");
      return call("cashOut", [id, mine]);
    }
  }
}

/** The connected wallet's vault state, read straight from Base Sepolia. */
export async function readVaultMe(address: Address, ticker: string, buyIds: number[]) {
  if (!STOCK_VAULT) return null;
  const vault = STOCK_VAULT as Address;
  const id = keccak256(toBytes(ticker));
  const chain = reader();
  const [shares, lockedUntil, usdc, voted] = await Promise.all([
    chain.readContract({ address: vault, abi: STOCK_VAULT_ABI, functionName: "sharesOf", args: [id, address] }),
    chain.readContract({ address: vault, abi: STOCK_VAULT_ABI, functionName: "lockedUntil", args: [id, address] }),
    chain.readContract({ address: BASE_USDC as Address, abi: ERC20_READ, functionName: "balanceOf", args: [address] }),
    Promise.all(buyIds.map((buyId) => chain.readContract({ address: vault, abi: STOCK_VAULT_ABI, functionName: "hasVoted", args: [id, BigInt(buyId), address] }))),
  ]);
  return {
    shares: Number(shares) / 1e6,
    lockedUntil: Number(lockedUntil),
    usdc: Number(usdc) / 1e6,
    voted: Object.fromEntries(buyIds.map((buyId, i) => [buyId, voted[i]])) as Record<number, boolean>,
  };
}
