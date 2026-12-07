import { shortAddr, allClubs, tickerFromSymbol } from "@/lib/stockclub/model";
import { findToken, useMarket, type TokenizedStock } from "@/lib/stockclub/market";
import { useStock } from "@/lib/stockclub/store";
import { Sparkline } from "@/components/bits";

const PAIR: Record<string, { symbol: string; name: string }> = {
  "S&P 500": { symbol: "^GSPC", name: "S&P 500" },
  AAPL: { symbol: "AAPL", name: "Apple" },
  NVDA: { symbol: "NVDA", name: "NVIDIA" },
  TSLA: { symbol: "TSLA", name: "Tesla" },
};

function navLabel(token: TokenizedStock): string {
  if (token.nav == null) return "NAV unavailable";
  const value = `NAV ${token.nav.toLocaleString("en-US", { style: "currency", currency: "USD" })}`;
  return token.stale ? `${value} (stale)` : value;
}


export function MarketTape() {
  const market = useMarket();
  const extras = useStock((s) => s.extras);
  const clubs = allClubs(extras);
  return (
    <>
      <section className="quote-row" aria-label="Market tape">
        {market.quotes.map((quote) => {
          const pair = PAIR[quote.symbol] ?? { symbol: quote.symbol, name: quote.symbol };
          const existing = clubs.find(
            (club) => club.stockSymbol?.toUpperCase() === pair.symbol.toUpperCase() || club.ticker === tickerFromSymbol(pair.symbol),
          );
          const href = existing
            ? `/club/${existing.ticker.toLowerCase()}`
            : `/create?symbol=${encodeURIComponent(pair.symbol)}&name=${encodeURIComponent(pair.name)}&type=Stock`;
          return (
            <a key={quote.symbol} className="quote" href={href}>
              <div>
                <strong>{quote.symbol}</strong>
                <span>
                  {quote.price} <em className={quote.up ? "up" : "down"}>{quote.change}</em>
                </span>
              </div>
              <Sparkline points={quote.points} up={quote.up} />
            </a>
          );
        })}
      </section>
      <p className="tape-note">
        The four cards are only a sample. Search any stock, ETF, or index in the bar above, then create a club for it.{" "}
        {market.status === "loading"
          ? "Loading live quotes."
          : market.quotesLive
            ? "Quotes from Yahoo Finance."
            : "Live quotes did not load."}
      </p>
    </>
  );
}

export function TokenNote({ ticker, symbol }: { ticker: string; symbol?: string | null }) {
  const market = useMarket();
  if (!market.tokensLive) return null;
  const token = findToken(market.tokens, ticker, symbol);
  if (!token) return <small className="token-ref">No Coinbase token on Base</small>;
  return (
    <small className="token-ref">
      {token.symbol} {navLabel(token)}
      {token.multiplier && Math.abs(token.multiplier - 1) > 1e-9 ? ` · ${token.multiplier.toFixed(4)} shares per token` : ""}
      {" · "}
      <a href={`https://basescan.org/token/${token.contract}`} target="_blank" rel="noreferrer">
        {shortAddr(token.contract)}
      </a>
    </small>
  );
}

/** Coinbase stocks on Base that have a fresh NAV. Clicking opens the club or starts one. */
export function NavBoard() {
  const market = useMarket();
  const extras = useStock((s) => s.extras);
  if (!market.tokensLive) return null;
  const clubs = allClubs(extras);
  const priced = market.tokens.filter((token) => token.nav != null && !token.stale);
  if (priced.length === 0) return null;
  return (
    <section className="nav-board" aria-label="Coinbase stocks on Base">
      <header className="section-head">
        <h2>Stocks on Base</h2>
        <small>
          {priced.length} of {market.tokens.length} Coinbase tokens with a fresh NAV. Prices only, nothing is bought here.
        </small>
      </header>
      <div className="nav-grid">
        {priced
          .map((token) => ({
            token,
            existing:
              clubs.find(
                (club) =>
                  club.stockSymbol?.toUpperCase().replace(/\./g, "-") === token.ticker || club.ticker === tickerFromSymbol(token.ticker),
              ) ?? null,
          }))
          // Stocks that already have a club come first, so they are never cut off.
          .sort((a, b) => Number(Boolean(b.existing)) - Number(Boolean(a.existing)))
          .slice(0, 16)
          .map(({ token, existing }) => {
            const href = existing
              ? `/club/${existing.ticker.toLowerCase()}`
              : `/create?symbol=${encodeURIComponent(token.ticker)}&name=${encodeURIComponent(token.name)}&type=Stock`;
            return (
              <a key={token.contract} className="nav-cell" href={href}>
                <strong>{token.symbol}</strong>
                <span>{token.nav?.toLocaleString("en-US", { style: "currency", currency: "USD" })}</span>
                <small>{existing ? `${existing.ticker} club` : "Start a club"}</small>
              </a>
            );
          })}
      </div>
    </section>
  );
}
