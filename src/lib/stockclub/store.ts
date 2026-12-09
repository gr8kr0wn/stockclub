import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Challenge, Club, Contribution, MemberRow, Membership, Post, Proposal, Split, Wallet } from "./model";
import { CLUB_REGISTRY } from "./chain";
import { factoryTicker } from "./test-stocks";
import { runVault, type VaultOp, claimNewStock, claimShare, claimTestShares, connectAccount, deployTreasury, depositUsdc, ensureMember, executeSpend, proposeSpend, proposeSplit, signIn, voteSpend } from "./wallet";

export type CreateInput = {
  name: string;
  ticker: string;
  description: string;
  rules: string;
  membership: Membership;
  split: Split;
  cover: string;
  stockSymbol?: string;
  stockName?: string;
  telegram?: string;
  x?: string;
  discord?: string;
  ops?: string;
};

type Result = { ok: true; ticker?: string; code?: string; message?: string } | { ok: false; reason: string };

type StockState = {
  wallet: Wallet | null;
  token: string | null;
  providerKind: "browser" | "coinbase" | null;
  joined: string[];
  minted: string[];
  extras: Club[];
  proposals: Proposal[];
  challenges: Challenge[];
  posts: Post[];
  contributions: Contribution[];
  members: MemberRow[];
  votes: Record<string, "yes" | "no">;
  entered: string[];
  cheers: string[];
  hidden: string[];
  points: number;
  registry: string | null;
  bumps: Record<string, number>;
  usdcAdd: Record<string, number>;
  stockAdd: Record<string, number>;
  connectOpen: boolean;
  connectError: string | null;
  busy: boolean;
  notice: string | null;
  query: string;
  openConnect: () => void;
  closeConnect: () => void;
  setNotice: (notice: string | null) => void;
  setQuery: (query: string) => void;
  refresh: () => Promise<void>;
  connect: (kind: "browser" | "coinbase") => Promise<void>;
  disconnect: () => Promise<void>;
  join: (ticker: string) => Promise<Result>;
  mintAndJoin: (ticker: string) => Promise<Result>;
  testFaucet: (token: string) => Promise<Result>;
  claimStock: (stockSymbol: string) => Promise<Result>;
  vault: (op: VaultOp) => Promise<Result>;
  createClub: (input: CreateInput) => Promise<Result>;
  contribute: (ticker: string, amount: number) => Promise<Result>;
  deploy: () => Promise<Result>;
  propose: (ticker: string, title: string, body: string, days: number) => Promise<Result>;
  proposeSpend: (ticker: string, title: string, body: string, days: number, amount: number, recipient: string) => Promise<Result>;
  executeSpend: (id: string) => Promise<Result>;
  registerOnBase: (ticker: string) => Promise<Result>;
  claimShare: (ticker: string) => Promise<Result>;
  vote: (id: string, choice: "yes" | "no") => Promise<Result>;
  challenge: (ticker: string, title: string, detail: string, reward: string) => Promise<Result>;
  publish: (ticker: string, kind: Post["kind"], body: string) => Promise<Result>;
  hidePost: (id: string) => Promise<Result>;
  enterChallenge: (id: string, ticker: string) => Promise<Result>;
  cheer: (ticker: string) => Promise<Result>;
  telegramCode: (ticker: string) => Promise<Result>;
  discordCode: (ticker: string) => Promise<Result>;
  saveNewsPrefs: (ticker: string, minutes: number, kind: string) => Promise<Result>;
};

function worldUrl(): string {
  if (typeof window === "undefined") return "/api/world";
  const prefix = window.location.pathname.match(/^\/hds-[a-z0-9]+-\d+-[a-z0-9]+/i)?.[0] ?? "";
  return `${prefix}/api/world`;
}

async function post(body: Record<string, unknown>, token: string | null): Promise<Result> {
  const response = await fetch(worldUrl(), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = (await response.json()) as Result;
  if (!data || typeof data.ok !== "boolean") return { ok: false, reason: "The club network did not answer." };
  return data;
}

const emptyMe = {
  joined: [] as string[],
  minted: [] as string[],
  votes: {} as Record<string, "yes" | "no">,
  entered: [] as string[],
  cheers: [] as string[],
  hidden: [] as string[],
  points: 0,
};

export const useStock = create<StockState>()(
  persist(
    (set, get) => ({
      wallet: null,
      token: null,
      providerKind: null,
      joined: [],
      minted: [],
      extras: [],
      proposals: [],
      challenges: [],
      posts: [],
      contributions: [],
      members: [],
      votes: {},
      entered: [],
      cheers: [],
      hidden: [],
      points: 0,
      registry: CLUB_REGISTRY,
      bumps: {},
      usdcAdd: {},
      stockAdd: {},
      connectOpen: false,
      connectError: null,
      busy: false,
      notice: null,
      query: "",
      openConnect: () => set({ connectOpen: true, connectError: null }),
      closeConnect: () => set({ connectOpen: false }),
      setNotice: (notice) => set({ notice }),
      setQuery: (query) => set({ query }),
      refresh: async () => {
        try {
          const token = get().token;
          const response = await fetch(worldUrl(), {
            headers: token ? { authorization: `Bearer ${token}` } : {},
          });
          if (!response.ok) return;
          const data = (await response.json()) as {
            clubs: Club[];
            proposals: Proposal[];
            challenges: Challenge[];
            posts: Post[];
            contributions: Contribution[];
            members: MemberRow[];
            registry: string | null;
            me: typeof emptyMe & { address: string | null };
          };
          set({
            extras: data.clubs ?? [],
            proposals: data.proposals ?? [],
            challenges: data.challenges ?? [],
            posts: data.posts ?? [],
            contributions: data.contributions ?? [],
            members: data.members ?? [],
            registry: data.registry ?? CLUB_REGISTRY,
            joined: data.me?.joined ?? [],
            minted: data.me?.minted ?? [],
            votes: data.me?.votes ?? {},
            entered: data.me?.entered ?? [],
            cheers: data.me?.cheers ?? [],
            hidden: data.me?.hidden ?? [],
            points: data.me?.points ?? 0,
          });
          if (token && data.me && !data.me.address) set({ wallet: null, token: null });
        } catch {
          set({ notice: "Clubs could not be loaded." });
        }
      },
      connect: async (kind) => {
        set({ busy: true, connectError: null });
        try {
          const { provider, address } = await connectAccount(kind);
          const nonce = (await post({ action: "nonce", address }, null)) as Result & { message?: string };
          if (!nonce.ok) {
            set({ connectError: nonce.reason, busy: false });
            return;
          }
          const signature = await signIn(provider, address, nonce.message ?? "");
          const session = (await post({ action: "session", address, signature }, null)) as Result & { token?: string };
          if (!session.ok || !session.token) {
            set({ connectError: session.ok ? "No session came back." : session.reason, busy: false });
            return;
          }
          set({
            wallet: { address: address.toLowerCase(), name: `${address.slice(0, 6)}…${address.slice(-4)}` },
            token: session.token,
            providerKind: kind,
            connectOpen: false,
            busy: false,
            notice: "Wallet signed in on Base.",
          });
          await get().refresh();
        } catch (error) {
          const message = error instanceof Error ? error.message : "Wallet connection failed.";
          set({ connectError: message, busy: false });
        }
      },
      disconnect: async () => {
        const token = get().token;
        if (token) await post({ action: "logout" }, token).catch(() => undefined);
        set({ wallet: null, token: null, providerKind: null, ...emptyMe, notice: "Wallet disconnected." });
      },
      join: async (ticker) => {
        const ready = await syncMember(get, set, ticker);
        if (!ready.ok) return ready;
        return act(get, set, { action: "join", ticker }, "You joined the club.");
      },
      mintAndJoin: async (ticker) => {
        const ready = await syncMember(get, set, ticker);
        if (!ready.ok) return ready;
        return act(get, set, { action: "mint", ticker }, "Membership collected.");
      },
      createClub: async (input) => {
        const kind = get().providerKind;
        const wallet = get().wallet;
        if (!wallet || !kind) return { ok: false, reason: "Connect a wallet first." };
        if (!get().registry) return { ok: false, reason: "The treasury contract is not on Base yet." };
        set({ busy: true });
        try {
          const { provider, address } = await connectAccount(kind);
          await ensureMember(provider, address, get().registry as `0x${string}`, input.ticker, input.membership === "collectible", wallet.address, input.split, input.ops || null);
        } catch (error) {
          const message = error instanceof Error ? error.message : "The wallet rejected the club.";
          set({ busy: false, notice: message });
          return { ok: false, reason: message };
        }
        return act(
          get,
          set,
          {
            action: "createClub",
            name: input.name,
            ticker: input.ticker,
            description: input.description,
            rules: input.rules,
            membership: input.membership,
            cover: input.cover,
            stockSymbol: input.stockSymbol ?? "",
            stockName: input.stockName ?? "",
            telegram: input.telegram ?? "",
            x: input.x ?? "",
            discord: input.discord ?? "",
            opsAddress: input.ops ?? "",
            members: input.split.members,
            ops: input.split.ops,
            founder: input.split.founder,
          },
          "Club is live. You are the founding admin.",
        );
      },
      contribute: async (ticker, amount) => {
        const whole = Math.round(amount);
        const kind = get().providerKind;
        if (!get().wallet || !kind) return { ok: false, reason: "Connect a wallet first." };
        if (!get().registry) return { ok: false, reason: "Deploy the treasury contract before sending USDC." };
        set({ busy: true });
        try {
          const { provider, address } = await connectAccount(kind);
          const txHash = await depositUsdc(provider, address, get().registry as `0x${string}`, ticker, whole);
          return act(get, set, { action: "contribute", ticker, amount: whole, txHash }, "USDC is in the Base treasury.");
        } catch (error) {
          const message = error instanceof Error ? error.message : "The wallet rejected the transfer.";
          set({ busy: false, notice: message });
          return { ok: false, reason: message };
        }
      },
      deploy: async () => {
        const kind = get().providerKind;
        if (!get().wallet || !kind) return { ok: false, reason: "Connect a wallet first." };
        set({ busy: true });
        try {
          const { provider, address } = await connectAccount(kind);
          const txHash = await deployTreasury(provider, address);
          return act(get, set, { action: "registry", txHash }, "Treasury contract is on Base.");
        } catch (error) {
          const message = error instanceof Error ? error.message : "Deploy was rejected.";
          set({ busy: false, notice: message });
          return { ok: false, reason: message };
        }
      },
      propose: (ticker, title, body, days) => act(get, set, { action: "propose", ticker, title, body, days }, "Proposal is open."),
      proposeSpend: async (ticker, title, body, days, amount, recipient) => {
        const kind = get().providerKind;
        const wallet = get().wallet;
        const club = get().extras.find((item) => item.ticker === ticker);
        if (!wallet || !kind || !club) return { ok: false, reason: "Connect a wallet first." };
        if (!get().registry) return { ok: false, reason: "The treasury contract is not on Base yet." };
        set({ busy: true });
        try {
          const { provider, address } = await connectAccount(kind);
          const registry = get().registry as `0x${string}`;
          await ensureMember(provider, address, registry, ticker, club.membership === "collectible", club.founderAddress, club.split, club.opsAddress);
          const closesAt = Math.floor(Date.now() / 1000) + days * 86_400;
          const whole = Math.round(amount);
          const directed = recipient.trim();
          const sent = directed
            ? await proposeSpend(provider, address, registry, ticker, directed as `0x${string}`, whole, closesAt)
            : await proposeSplit(provider, address, registry, ticker, whole, closesAt);
          return act(
            get,
            set,
            {
              action: "proposeSpend",
              ticker,
              title,
              body,
              days,
              amount: whole,
              recipient: directed,
              split: !directed,
              chainId: sent.chainId,
              txHash: sent.hash,
            },
            directed ? "Payout vote is open. Nothing moves until it passes." : "Split vote is open. Nothing moves until it passes.",
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : "The wallet rejected the payout.";
          set({ busy: false, notice: message });
          return { ok: false, reason: message };
        }
      },
      executeSpend: async (id) => {
        const kind = get().providerKind;
        const proposal = get().proposals.find((item) => item.id === id);
        if (!get().wallet || !kind || !proposal || proposal.chainId == null) return { ok: false, reason: "That is not a payout." };
        if (!get().registry) return { ok: false, reason: "The treasury contract is not on Base yet." };
        set({ busy: true });
        try {
          const { provider, address } = await connectAccount(kind);
          const txHash = await executeSpend(provider, address, get().registry as `0x${string}`, proposal.ticker, proposal.chainId);
          return act(get, set, { action: "executeSpend", id, txHash }, "USDC left the treasury.");
        } catch (error) {
          const message = error instanceof Error ? error.message : "The payout was rejected.";
          set({ busy: false, notice: message });
          return { ok: false, reason: message };
        }
      },
      vote: async (id, choice) => {
        const proposal = get().proposals.find((item) => item.id === id);
        const kind = get().providerKind;
        if (proposal?.chainId != null) {
          const club = get().extras.find((item) => item.ticker === proposal.ticker);
          if (!get().wallet || !kind || !get().registry || !club) return { ok: false, reason: "Connect a wallet first." };
          set({ busy: true });
          try {
            const { provider, address } = await connectAccount(kind);
            const registry = get().registry as `0x${string}`;
            await ensureMember(provider, address, registry, proposal.ticker, club.membership === "collectible", club.founderAddress, club.split, club.opsAddress);
            const txHash = await voteSpend(provider, address, registry, proposal.ticker, proposal.chainId, choice === "yes");
            return act(get, set, { action: "vote", id, choice, txHash }, choice === "yes" ? "Voted yes." : "Voted no.");
          } catch (error) {
            const message = error instanceof Error ? error.message : "The wallet rejected the vote.";
            set({ busy: false, notice: message });
            return { ok: false, reason: message };
          }
        }
        return act(get, set, { action: "vote", id, choice }, choice === "yes" ? "Voted yes." : "Voted no.");
      },
      registerOnBase: async (ticker) => {
        const ready = await syncMember(get, set, ticker);
        if (!ready.ok) return ready;
        set({ busy: false, notice: "This wallet is registered on the treasury." });
        return ready;
      },
      vault: async (op) => {
        const kind = get().providerKind;
        if (!get().wallet || !kind) return { ok: false, reason: "Connect a wallet first." };
        set({ busy: true });
        const done: Record<VaultOp["kind"], string> = {
          deposit: "USDC is in the club vault. Your vault shares went up.",
          propose: "Buy vote is open. Members vote with their vault shares.",
          vote: "Vote counted. Your vault shares stay locked until the vote closes.",
          execute: "Done. The vault bought the stock.",
          cashOut: "Cashed out. Your slice of the stock and USDC is in your wallet.",
        };
        try {
          const { provider, address } = await connectAccount(kind);
          await runVault(provider, address, op);
          set({ busy: false, notice: done[op.kind] });
          return { ok: true };
        } catch (error) {
          const raw = error instanceof Error ? error.message : "The wallet rejected it.";
          const known: [RegExp, string][] = [
            [/locked/, "Your shares are locked until the votes you joined close."],
            [/voted/, "You already voted on this one."],
            [/lost/, "This vote did not pass: it needs more than half the shares to vote, and more yes than no."],
            [/open/, "The vote is still open."],
            [/member/, "Deposit into the vault first. Only vault members can do that."],
            [/window/, "Pick a vote length between 6 minutes and 30 days."],
            [/amount/, "That's more USDC than the vault holds."],
            [/stocks/, "This vault already holds the maximum of 8 different stocks."],
          ];
          const reason = known.find(([re]) => re.test(raw))?.[1] ?? raw;
          set({ busy: false, notice: reason });
          return { ok: false, reason };
        }
      },
      claimStock: async (stockSymbol) => {
        const kind = get().providerKind;
        if (!get().wallet || !kind) return { ok: false, reason: "Connect a wallet first." };
        const underlying = factoryTicker(stockSymbol);
        if (!underlying) return { ok: false, reason: "That ticker can't get a test token." };
        set({ busy: true });
        try {
          const { provider, address } = await connectAccount(kind);
          await claimNewStock(provider, address, underlying);
          set({ busy: false, notice: `5 test t${underlying}c landed in your wallet. They have no value.` });
          return { ok: true };
        } catch (error) {
          const message = error instanceof Error ? error.message : "The claim did not go through.";
          const reason = /wait/i.test(message) ? "One claim per hour per wallet. Try again later." : message;
          set({ busy: false, notice: reason });
          return { ok: false, reason };
        }
      },
      testFaucet: async (token) => {
        const kind = get().providerKind;
        if (!get().wallet || !kind) return { ok: false, reason: "Connect a wallet first." };
        set({ busy: true });
        try {
          const { provider, address } = await connectAccount(kind);
          await claimTestShares(provider, address, token as `0x${string}`);
          set({ busy: false, notice: "5 test shares landed in your wallet. They have no value." });
          return { ok: true };
        } catch (error) {
          const message = error instanceof Error ? error.message : "The faucet did not send.";
          const reason = /wait/i.test(message) ? "One claim per hour per wallet. Try again later." : message;
          set({ busy: false, notice: reason });
          return { ok: false, reason };
        }
      },
      claimShare: async (ticker) => {
        const kind = get().providerKind;
        if (!get().wallet || !kind || !get().registry) return { ok: false, reason: "Connect a wallet first." };
        set({ busy: true });
        try {
          const { provider, address } = await connectAccount(kind);
          await claimShare(provider, address, get().registry as `0x${string}`, ticker);
          set({ busy: false, notice: "Your share is in your wallet." });
          return { ok: true };
        } catch (error) {
          const message = error instanceof Error ? error.message : "Nothing to claim yet.";
          set({ busy: false, notice: message });
          return { ok: false, reason: message };
        }
      },
      challenge: (ticker, title, detail, reward) =>
        act(get, set, { action: "challenge", ticker, title, detail, reward }, "Challenge is up."),
      publish: (ticker, kind, body) => act(get, set, { action: "post", ticker, kind, body }, "Posted to the club."),
      hidePost: (id) => act(get, set, { action: "hide", id }, "Post hidden."),
      enterChallenge: (id) => act(get, set, { action: "enter", id }, "You're in. One entry is enough."),
      cheer: (ticker) => act(get, set, { action: "cheer", ticker }, "You backed the club."),
      telegramCode: async (ticker) => {
        const token = get().token;
        if (!token) return { ok: false as const, reason: "Connect a wallet first." };
        return post({ action: "telegramCode", ticker }, token);
      },
      discordCode: async (ticker) => {
        const token = get().token;
        if (!token) return { ok: false as const, reason: "Connect a wallet first." };
        return post({ action: "discordCode", ticker }, token);
      },
      saveNewsPrefs: async (ticker, minutes, kind) => {
        const token = get().token;
        if (!token) return { ok: false as const, reason: "Connect a wallet first." };
        return post({ action: "newsPrefs", ticker, minutes, kind }, token);
      },
    }),
    {
      name: "stockclub-v2",
      skipHydration: true,
      partialize: (state) => ({
        wallet: state.wallet,
        token: state.token,
        providerKind: state.providerKind,
      }),
    },
  ),
);

async function syncMember(get: () => StockState, set: (partial: Partial<StockState>) => void, ticker: string): Promise<Result> {
  const kind = get().providerKind;
  const wallet = get().wallet;
  const club = get().extras.find((item) => item.ticker === ticker);
  if (!wallet || !kind || !club) return { ok: false, reason: "Connect a wallet first." };
  if (!get().registry) return { ok: false, reason: "The treasury contract is not on Base yet." };
  set({ busy: true });
  try {
    const { provider, address } = await connectAccount(kind);
    await ensureMember(
      provider,
      address,
      get().registry as `0x${string}`,
      ticker,
      club.membership === "collectible",
      club.founderAddress,
      club.split,
      club.opsAddress,
    );
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : "The wallet rejected membership.";
    set({ busy: false, notice: message });
    return { ok: false, reason: message };
  }
}

async function act(
  get: () => StockState,
  set: (partial: Partial<StockState>) => void,
  body: Record<string, unknown>,
  notice: string,
): Promise<Result> {
  if (!get().token) return { ok: false, reason: "Connect a wallet first." };
  set({ busy: true });
  const result = await post(body, get().token);
  if (!result.ok) {
    set({ busy: false, notice: result.reason });
    return result;
  }
  await get().refresh();
  set({ busy: false, notice });
  return result;
}
