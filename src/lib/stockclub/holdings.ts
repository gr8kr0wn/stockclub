import { useCallback, useEffect, useState } from "react";

export type Holder = { address: string; shares: number };

export type ClubHoldings = {
  ticker: string;
  /** Null when no test token exists for this stock yet. Anyone can create one. */
  token: { symbol: string; address: string; underlying: string } | null;
  /** The ticker the factory would use, or null if it cannot make one. */
  underlying: string | null;
  /** USD per share. Coinbase NAV when fresh, otherwise the last market price. */
  price: number | null;
  priceSource: "nav" | "market" | null;
  holders: Holder[];
  totalShares: number;
  value: number | null;
};

export type HoldingsSnapshot = { clubs: ClubHoldings[]; at: string | null };

const EMPTY: HoldingsSnapshot = { clubs: [], at: null };

function apiUrl(path: string): string {
  if (typeof window === "undefined") return path;
  const prefix = window.location.pathname.match(/^\/hds-[a-z0-9]+-\d+-[a-z0-9]+/i)?.[0] ?? "";
  return `${prefix}${path}`;
}

let pending: Promise<HoldingsSnapshot> | null = null;
const listeners = new Set<(next: HoldingsSnapshot) => void>();

async function fetchHoldings(fresh: boolean): Promise<HoldingsSnapshot> {
  const response = await fetch(apiUrl(`/api/holdings${fresh ? "?fresh=1" : ""}`), { headers: { Accept: "application/json" } });
  if (!response.ok) return EMPTY;
  const data = (await response.json()) as HoldingsSnapshot;
  return Array.isArray(data?.clubs) ? data : EMPTY;
}

/** Shared across components so the page fetches once. `reload` re-reads Base after a faucet claim. */
export function useHoldings(): { holdings: HoldingsSnapshot; reload: () => void } {
  const [holdings, setHoldings] = useState<HoldingsSnapshot>(EMPTY);
  useEffect(() => {
    let cancel = false;
    const listener = (next: HoldingsSnapshot) => {
      if (!cancel) setHoldings(next);
    };
    listeners.add(listener);
    pending ??= fetchHoldings(false).catch(() => EMPTY);
    void pending.then(listener);
    return () => {
      cancel = true;
      listeners.delete(listener);
    };
  }, []);
  const reload = useCallback(() => {
    // Re-read now, then again a few seconds later in case the RPC node was a block behind.
    const run = () => {
      pending = fetchHoldings(true).catch(() => EMPTY);
      void pending.then((next) => listeners.forEach((fn) => fn(next)));
    };
    run();
    setTimeout(run, 4000);
  }, []);
  return { holdings, reload };
}

export function usd(n: number | null): string {
  if (n == null) return "—";
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
}

export function shares(n: number): string {
  return n.toLocaleString("en-US", { maximumFractionDigits: 4 });
}
