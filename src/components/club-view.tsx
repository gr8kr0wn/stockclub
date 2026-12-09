import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Empty, Mark } from "@/components/bits";
import { TokenNote } from "@/components/market-bits";
import {
  compact,
  findClub,
  membersOf,
  money,
  scoreOf,
  socialHref,
  treasuryOf,
  type Post,
} from "@/lib/stockclub/model";
import { useStock } from "@/lib/stockclub/store";
import { shares, usd, useHoldings } from "@/lib/stockclub/holdings";
import { BASE_EXPLORER } from "@/lib/stockclub/chain";
import { factoryTicker } from "@/lib/stockclub/test-stocks";
import { readVaultMe } from "@/lib/stockclub/wallet";

const TABS = ["Overview", "Holdings", "Vault", "Feed", "Treasury", "Challenges", "Governance", "Members"] as const;
type Tab = (typeof TABS)[number];

export function ClubView({ ticker }: { ticker: string }) {
  const extras = useStock((s) => s.extras);
  const club = findClub(ticker, extras);
  const [tab, setTab] = useState<Tab>("Overview");
  const bumps = useStock((s) => s.bumps);
  const usdcAdd = useStock((s) => s.usdcAdd);
  const stockAdd = useStock((s) => s.stockAdd);
  const joined = useStock((s) => s.joined);
  const minted = useStock((s) => s.minted);
  const wallet = useStock((s) => s.wallet);
  const join = useStock((s) => s.join);
  const mintAndJoin = useStock((s) => s.mintAndJoin);
  const openConnect = useStock((s) => s.openConnect);
  const contributions = useStock((s) => s.contributions);
  const contribute = useStock((s) => s.contribute);
  const votes = useStock((s) => s.votes);
  const vote = useStock((s) => s.vote);
  const userPosts = useStock((s) => s.posts);
  const proposals = useStock((s) => s.proposals);
  const challenges = useStock((s) => s.challenges);
  const members = useStock((s) => s.members);
  const registry = useStock((s) => s.registry);
  const hidden = useStock((s) => s.hidden);
  const publish = useStock((s) => s.publish);
  const hidePost = useStock((s) => s.hidePost);
  const entered = useStock((s) => s.entered);
  const enterChallenge = useStock((s) => s.enterChallenge);
  const propose = useStock((s) => s.propose);
  const proposeSpend = useStock((s) => s.proposeSpend);
  const executePayout = useStock((s) => s.executeSpend);
  const registerOnBase = useStock((s) => s.registerOnBase);
  const claimShare = useStock((s) => s.claimShare);
  const postChallenge = useStock((s) => s.challenge);
  const deploy = useStock((s) => s.deploy);
  const [amount, setAmount] = useState("100");
  const [draft, setDraft] = useState("");
  const [kind, setKind] = useState<Post["kind"]>("update");
  const [proposalTitle, setProposalTitle] = useState("");
  const [proposalBody, setProposalBody] = useState("");
  const [payoutAmount, setPayoutAmount] = useState("");
  const [payoutTo, setPayoutTo] = useState("");
  const [challengeTitle, setChallengeTitle] = useState("");
  const [challengeDetail, setChallengeDetail] = useState("");
  const [challengeReward, setChallengeReward] = useState("");
  const member = club ? joined.includes(club.ticker) : false;

  const roster = useMemo(() => {
    if (!club) return [];
    return members
      .filter((person) => person.ticker === club.ticker)
      .map((person) => ({ name: person.address.slice(0, 6) + "…" + person.address.slice(-4), role: person.role }));
  }, [club, members]);

  if (!club) {
    return (
      <div className="page">
        <Empty title="No club on that ticker" body="It may not exist yet. Create it and take the mark." />
        <Link to="/create" className="btn btn-lime">
          Create a Club
        </Link>
      </div>
    );
  }

  const founder = wallet?.address === club.founderAddress;
  const needsMint = club.membership === "collectible" && !minted.includes(club.ticker) && !member;
  const membersCount = membersOf(club, bumps);
  const treasury = treasuryOf(club, usdcAdd, stockAdd);
  const posts = userPosts.filter((post) => post.ticker === club.ticker && !hidden.includes(post.id));
  const clubProposals = proposals.filter((item) => item.ticker === club.ticker);
  const clubChallenges = challenges.filter((item) => item.ticker === club.ticker);
  const txs = contributions.filter((row) => row.ticker === club.ticker);
  function gate(action: () => void | Promise<unknown>) {
    if (!wallet) {
      openConnect();
      return;
    }
    void action();
  }

  return (
    <div className="page club-page">
      <header className="club-hero">
        <img src={club.cover} alt="" />
        <div className="club-hero-copy">
          <p className="kicker">
            <span>stockclub.app/club/{club.ticker.toLowerCase()}</span>
          </p>
          <h1>
            <Mark ticker={club.ticker} /> {club.name}
          </h1>
          {club.stockSymbol ? <p className="paired">Paired with {club.stockSymbol}{club.stockName ? ` · ${club.stockName}` : ""}</p> : null}
          <Socials club={club} />
          <p className="lede">{club.description}</p>
          <div className="club-hero-stats">
            <span><b>{compact(membersCount)}</b> members</span>
            <span><b>{money(treasury.total)}</b> treasury</span>
            <span><b>{scoreOf(club, bumps, usdcAdd).toLocaleString("en-US")}</b> score</span>
            <span><b>{club.membership === "free" ? "Free" : "Collectible"}</b> membership</span>
          </div>
          {member ? (
            <span className="pill pill-lime">Member{founder ? " · Admin" : ""}</span>
          ) : (
            <button
              type="button"
              className="btn btn-lime"
              onClick={() => gate(() => (needsMint ? mintAndJoin(club.ticker) : join(club.ticker)))}
            >
              {needsMint ? "Mint membership" : "Join Club"}
            </button>
          )}
        </div>
      </header>

      <StockField
        symbol={club.stockSymbol}
        ticker={club.ticker}
        telegramLinked={club.telegramLinked}
        discordLinked={club.discordLinked}
        minutes={club.newsMinutes}
        kind={club.newsKind}
        founder={founder}
      />

      <div className="tabs" role="tablist">
        {TABS.map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={tab === item}
            className={tab === item ? "is-active" : undefined}
            onClick={() => setTab(item)}
          >
            {item}
          </button>
        ))}
      </div>

      {tab === "Overview" ? (
        <div className="two">
          <article className="panel">
            <h2>Club rules</h2>
            <p>{club.rules}</p>
            <h2>Revenue split</h2>
            <div className="split-meters">
              <SplitMeter label="Members" value={club.split.members} />
              <SplitMeter label="Club ops" value={club.split.ops} />
              <SplitMeter label="Founder" value={club.split.founder} />
            </div>
          </article>
          <article className="panel">
            <h2>This week</h2>
            <p className="stat-inline">{club.weeklyActivity + (member ? 1 : 0)} meaningful actions</p>
            <p className="muted">
              Founded {club.founded} by {club.founder}. The club is the product — the ticker is the identity.
            </p>
          </article>
        </div>
      ) : null}

      {tab === "Feed" ? (
        <div className="stack">
          <form
            className="panel composer"
            onSubmit={(event) => {
              event.preventDefault();
              gate(async () => {
                const result = await publish(club.ticker, kind, draft);
                if (result.ok) setDraft("");
              });
            }}
          >
            <div className="seg">
              {(["update", "research", "meme"] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  className={kind === item ? "is-active" : undefined}
                  onClick={() => setKind(item)}
                >
                  {item}
                </button>
              ))}
            </div>
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={member ? "Share a meme, a note, or an update." : "Join to post."}
              rows={3}
            />
            <button type="submit" className="btn btn-lime btn-slim">
              Publish
            </button>
          </form>
          {posts.length === 0 ? <Empty title="Quiet floor" body="Be the first post on this ticker." /> : null}
          {posts.map((post) => (
            <article key={post.id} className="panel post">
              <header>
                <strong>{post.author}</strong>
                <span className="pill">{post.kind}</span>
                {founder ? (
                  <button type="button" className="text-link" onClick={() => hidePost(post.id)}>
                    Hide
                  </button>
                ) : null}
              </header>
              <p>{post.body}</p>
              <small className="muted">{post.likes} likes</small>
            </article>
          ))}
        </div>
      ) : null}

      {tab === "Treasury" ? (
        <div className="stack">
          <article className="panel">
            <h2>{club.name} treasury</h2>
            <p className="fine">
              {registry
                ? "USDC sits in the club contract. A passed vote can send it to one wallet, or split it by the percentages. The total drops when it is released. To buy stock together, use the Vault tab."
                : "The treasury contract is not on Base yet. Deploy it before any USDC can move. To buy stock together, use the Vault tab."}
            </p>
            <div className="stat-row">
              <div>
                <strong>{money(treasury.usdc)}</strong>
                <span>USDC</span>
              </div>
              <div>
                <strong>{money(treasury.stock)}</strong>
                <span>Allocated {club.ticker}</span>
                <TokenNote ticker={club.ticker} symbol={club.stockSymbol} />
              </div>
              <div>
                <strong>{money(treasury.total)}</strong>
                <span>Total</span>
              </div>
            </div>
          </article>
          <form
            className="panel row-form"
            onSubmit={(event) => {
              event.preventDefault();
              gate(() => contribute(club.ticker, Number(amount)));
            }}
          >
            <label>
              Contribute USDC
              <input
                inputMode="numeric"
                value={amount}
                onChange={(event) => setAmount(event.target.value.replace(/[^\d]/g, ""))}
              />
            </label>
            <button type="submit" className="btn btn-lime">
              {registry ? "Send USDC" : "Treasury not deployed"}
            </button>
          </form>
          {registry ? (
            <p className="muted">
              Contract{" "}
              <a href={`${"https://sepolia.basescan.org"}/address/${registry}`} target="_blank" rel="noreferrer">
                {registry}
              </a>
            </p>
          ) : (
            <button type="button" className="btn btn-white" onClick={() => gate(() => deploy())}>
              Deploy treasury on Base Sepolia
            </button>
          )}
          <article className="panel">
            <h2>Transactions</h2>
            {txs.length === 0 ? <p className="muted">No confirmed USDC deposits yet.</p> : null}
            <ul className="tx-list">
              {txs.map((row) => (
                <li key={row.id}>
                  <span>USDC in</span>
                  <b>{money(row.amount)}</b>
                  <small>{new Date(row.at).toLocaleString()}</small>
                </li>
              ))}
            </ul>
          </article>
        </div>
      ) : null}

      {tab === "Challenges" ? (
        <div className="featured-grid">
          <form
            className="panel form"
            onSubmit={(event) => {
              event.preventDefault();
              gate(async () => {
                const result = await postChallenge(club.ticker, challengeTitle, challengeDetail, challengeReward);
                if (result.ok) {
                  setChallengeTitle("");
                  setChallengeDetail("");
                  setChallengeReward("");
                }
              });
            }}
          >
            <h2>New challenge</h2>
            <label>
              Title
              <input value={challengeTitle} onChange={(event) => setChallengeTitle(event.target.value)} placeholder="Ship one sourced note" />
            </label>
            <label>
              What done looks like
              <textarea value={challengeDetail} onChange={(event) => setChallengeDetail(event.target.value)} rows={3} />
            </label>
            <label>
              Reward
              <input value={challengeReward} onChange={(event) => setChallengeReward(event.target.value)} placeholder="Club points" />
            </label>
            <button type="submit" className="btn btn-lime btn-slim">Post challenge</button>
          </form>
          {clubChallenges.length === 0 ? (
            <Empty title="No challenges" body="Members can post one. Nothing is preloaded." />
          ) : null}
          {clubChallenges.map((challenge) => {
            const done = entered.includes(challenge.id);
            return (
              <article key={challenge.id} className="panel challenge">
                <h2>{challenge.title}</h2>
                <p>{challenge.detail}</p>
                <p className="muted">{challenge.reward}</p>
                <strong>{challenge.entries} entries</strong>
                <button
                  type="button"
                  className="btn btn-white"
                  disabled={done}
                  onClick={() => gate(() => enterChallenge(challenge.id, club.ticker))}
                >
                  {done ? "Entered" : "Enter"}
                </button>
              </article>
            );
          })}
        </div>
      ) : null}

      {tab === "Governance" ? (
        <div className="stack">
          <form
            className="panel form"
            onSubmit={(event) => {
              event.preventDefault();
              gate(async () => {
                const amount = Number(payoutAmount);
                const sending = payoutAmount.trim() !== "";
                const result = sending
                  ? await proposeSpend(club.ticker, proposalTitle, proposalBody, 3, amount, payoutTo.trim())
                  : await propose(club.ticker, proposalTitle, proposalBody, 3);
                if (result.ok) {
                  setProposalTitle("");
                  setProposalBody("");
                  setPayoutAmount("");
                  setPayoutTo("");
                }
              });
            }}
          >
            <h2>New proposal</h2>
            <label>
              Title
              <input value={proposalTitle} onChange={(event) => setProposalTitle(event.target.value)} placeholder="Hold the USDC" />
            </label>
            <label>
              Reason
              <textarea value={proposalBody} onChange={(event) => setProposalBody(event.target.value)} rows={3} />
            </label>
            <label>
              USDC to send
              <input value={payoutAmount} onChange={(event) => setPayoutAmount(event.target.value)} inputMode="numeric" placeholder="Leave empty if this vote should not move money" />
            </label>
            <label>
              Send it to
              <input value={payoutTo} onChange={(event) => setPayoutTo(event.target.value)} placeholder="0x wallet that receives it" />
            </label>
            <p className="muted">Enter an amount. Add a wallet to send the whole amount there. Leave the wallet empty and the amount is split: members, ops, and founder. More than half the members must vote, and yes has to beat no. Members claim their share after it is released.</p>
            <button type="submit" className="btn btn-lime btn-slim">{payoutAmount.trim() ? "Open a 3-day payout vote" : "Open a 3-day vote"}</button>
          </form>
          {wallet && (member || founder) ? (
            <div className="hero-actions">
              <button type="button" className="btn btn-ghost btn-slim" onClick={() => gate(() => registerOnBase(club.ticker))}>
                Register on Base
              </button>
              <button type="button" className="btn btn-white btn-slim" onClick={() => gate(() => claimShare(club.ticker))}>
                Claim my share
              </button>
            </div>
          ) : null}
          {clubProposals.length === 0 ? (
            <Empty title="No open proposals" body="Members can ask the club to send USDC. A yes does not buy a stock, and the money stays put until the vote passes and someone releases it." />
          ) : null}
          {clubProposals.map((proposal) => {
            const choice = votes[proposal.id];
            const yes = proposal.yes;
            const no = proposal.no;
            const total = yes + no;
            return (
              <article key={proposal.id} className="panel">
                <p className="kicker">
                  <span>Proposal {proposal.id}</span>
                </p>
                <h2>{proposal.title}</h2>
                <p>{proposal.body}</p>
                {proposal.amount ? (
                  <p className="muted">
                    {proposal.executed
                      ? proposal.recipient
                        ? `Sent ${proposal.amount} USDC to ${proposal.recipient}.`
                        : `Split ${proposal.amount} USDC. Members can claim their share.`
                      : proposal.recipient
                        ? `Sends ${proposal.amount} USDC to ${proposal.recipient} if yes wins.`
                        : `Splits ${proposal.amount} USDC across members, ops, and the founder if yes wins.`}
                  </p>
                ) : null}
                <div className="vote-bar" aria-hidden="true">
                  <i style={{ width: `${total ? (yes / total) * 100 : 50}%` }} />
                </div>
                <div className="vote-meta">
                  <span>Yes {yes}</span>
                  <span>No {no}</span>
                  <span>{proposal.daysLeft} days left</span>
                </div>
                <div className="hero-actions">
                  <button type="button" className="btn btn-lime btn-slim" disabled={Boolean(choice) || proposal.executed} onClick={() => gate(() => vote(proposal.id, "yes"))}>
                    {choice === "yes" ? "Voted yes" : "Yes"}
                  </button>
                  <button type="button" className="btn btn-ghost btn-slim" disabled={Boolean(choice) || proposal.executed} onClick={() => gate(() => vote(proposal.id, "no"))}>
                    {choice === "no" ? "Voted no" : "No"}
                  </button>
                  {proposal.amount && proposal.daysLeft === 0 && !proposal.executed ? (
                    <button type="button" className="btn btn-lime btn-slim" onClick={() => gate(() => executePayout(proposal.id))}>
                      Release USDC
                    </button>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      ) : null}

      {tab === "Holdings" ? (
        <HoldingsPanel
          ticker={club.ticker}
          stockSymbol={club.stockSymbol}
          connected={Boolean(wallet)}
          myAddress={wallet?.address ?? null}
          member={member}
          onConnect={openConnect}
        />
      ) : null}

      {tab === "Vault" ? (
        <VaultPanel ticker={club.ticker} stockSymbol={club.stockSymbol} myAddress={wallet?.address ?? null} onConnect={openConnect} />
      ) : null}

      {tab === "Members" ? (
        <ul className="member-list panel">
          {roster.map((person) => (
            <li key={`${person.role}-${person.name}`}>
              <span className="avatar">{person.name.slice(0, 1).toUpperCase()}</span>
              <strong>{person.name}</strong>
              <span className="pill">{person.role}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function HoldingsPanel({
  ticker,
  stockSymbol,
  connected,
  myAddress,
  member,
  onConnect,
}: {
  ticker: string;
  stockSymbol: string | null;
  connected: boolean;
  myAddress: string | null;
  member: boolean;
  onConnect: () => void;
}) {
  const { holdings, reload } = useHoldings();
  const faucet = useStock((s) => s.testFaucet);
  const claimStock = useStock((s) => s.claimStock);
  const busy = useStock((s) => s.busy);
  const row = holdings.clubs.find((item) => item.ticker === ticker) ?? null;
  const token = row?.token ?? null;
  const underlying = row?.underlying ?? factoryTicker(stockSymbol);
  const mine = row?.holders.find((holder) => holder.address.toLowerCase() === myAddress?.toLowerCase()) ?? null;

  if (!stockSymbol) {
    return (
      <article className="panel">
        <h2>Holdings</h2>
        <p className="muted">This club is not paired with a stock, so there is nothing to hold.</p>
      </article>
    );
  }
  if (!holdings.at) {
    return (
      <article className="panel">
        <h2>Holdings</h2>
        <p className="muted">Reading Base Sepolia…</p>
      </article>
    );
  }
  if (!token) {
    return (
      <article className="panel holdings-head">
        <p className="kicker">
          <span>Testnet only · no value</span>
        </p>
        <h2>{underlying ? `t${underlying}c held by members` : `No test token for ${stockSymbol}`}</h2>
        {underlying ? (
          <>
            <p className="muted">
              Nobody has claimed yet. The first claim creates the token and sends you 5 test shares, all in one transaction.
            </p>
            <div className="holdings-actions">
              {connected ? (
                <button
                  type="button"
                  className="btn btn-lime"
                  disabled={busy}
                  onClick={() =>
                    void claimStock(stockSymbol).then((result) => {
                      if (result.ok) reload();
                    })
                  }
                >
                  Get 5 test t{underlying}c
                </button>
              ) : (
                <button type="button" className="btn btn-lime" onClick={onConnect}>
                  Connect to get test shares
                </button>
              )}
            </div>
            {connected && !member ? <p className="muted">Join the club so your shares count here.</p> : null}
          </>
        ) : (
          <p className="muted">{stockSymbol} can't get a test token: the ticker is too long or uses unusual characters.</p>
        )}
      </article>
    );
  }

  return (
    <div className="stack">
      <article className="panel holdings-head">
        <div>
          <p className="kicker">
            <span>Testnet only · no value</span>
          </p>
          <h2>{token.symbol} held by members</h2>
          <p className="muted">
            Each member holds test shares in their own wallet. The club pools nothing. Value uses{" "}
            {row?.priceSource === "nav" ? "the Coinbase NAV" : row?.priceSource === "market" ? "the last market price" : "no price yet"} for{" "}
            {token.underlying}.
          </p>
        </div>
        <div className="holdings-stats">
          <span>
            <b>{row ? shares(row.totalShares) : "…"}</b> shares
          </span>
          <span>
            <b>{row ? usd(row.value) : "…"}</b> make-believe value
          </span>
          <span>
            <b>{row ? row.holders.length : "…"}</b> holders
          </span>
        </div>
        <div className="holdings-actions">
          {connected ? (
            <button
              type="button"
              className="btn btn-lime"
              disabled={busy}
              onClick={() =>
                void faucet(token.address).then((result) => {
                  if (result.ok) reload();
                })
              }
            >
              Get 5 test {token.symbol}
            </button>
          ) : (
            <button type="button" className="btn btn-lime" onClick={onConnect}>
              Connect to get test shares
            </button>
          )}
          <a className="btn btn-ghost" href={`${BASE_EXPLORER}/token/${token.address}`} target="_blank" rel="noreferrer">
            Token on Basescan
          </a>
        </div>
        {connected && !member ? <p className="muted">Join the club so your shares count here.</p> : null}
        {mine ? <p className="muted">You hold {shares(mine.shares)} {token.symbol}.</p> : null}
      </article>

      {row && row.holders.length > 0 ? (
        <ol className="board panel">
          {row.holders.map((holder, index) => (
            <li key={holder.address}>
              <span className="rank-n">#{index + 1}</span>
              <strong>{holder.address.slice(0, 6)}…{holder.address.slice(-4)}</strong>
              <small>{shares(holder.shares)} {token.symbol}</small>
              <b>{row.price == null ? "—" : usd(holder.shares * row.price)}</b>
            </li>
          ))}
        </ol>
      ) : (
        <Empty title="No holders yet" body="Members who claim test shares show up here." />
      )}
    </div>
  );
}

function VaultPanel({
  ticker,
  stockSymbol,
  myAddress,
  onConnect,
}: {
  ticker: string;
  stockSymbol: string | null;
  myAddress: string | null;
  onConnect: () => void;
}) {
  const { holdings, reload } = useHoldings();
  const runVault = useStock((s) => s.vault);
  const busy = useStock((s) => s.busy);
  const [deposit, setDeposit] = useState("10");
  const [spend, setSpend] = useState("");
  const [minutes, setMinutes] = useState(10);
  const [me, setMe] = useState<Awaited<ReturnType<typeof readVaultMe>>>(null);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  const row = holdings.clubs.find((item) => item.ticker === ticker) ?? null;
  const vault = row?.vault ?? null;
  const underlying = row?.underlying ?? factoryTicker(stockSymbol);
  const price = row?.price ?? null;
  const buyIdsKey = (vault?.buys ?? []).map((b) => b.id).join(",");

  useEffect(() => {
    const timer = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  const refreshMe = useCallback(() => {
    if (!myAddress) return;
    const ids = buyIdsKey ? buyIdsKey.split(",").map(Number) : [];
    void readVaultMe(myAddress as `0x${string}`, ticker, ids).then(setMe).catch(() => setMe(null));
  }, [myAddress, ticker, buyIdsKey]);
  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const act = (op: Parameters<typeof runVault>[0]) =>
    void runVault(op).then((result) => {
      if (result.ok) {
        reload();
        setTimeout(refreshMe, 1500);
      }
    });

  if (!stockSymbol || !underlying) {
    return (
      <article className="panel">
        <h2>Stock vault</h2>
        <p className="muted">This club is not paired with a stock, so its vault has nothing to buy.</p>
      </article>
    );
  }
  if (!holdings.at) {
    return (
      <article className="panel">
        <h2>Stock vault</h2>
        <p className="muted">Reading Base Sepolia…</p>
      </article>
    );
  }

  const total = vault?.totalShares ?? 0;
  const myShares = me?.shares ?? 0;
  const myPct = total > 0 ? (myShares / total) * 100 : 0;
  const locked = me && me.lockedUntil > now ? me.lockedUntil : 0;
  const spendNum = Number(spend) || 0;
  const sharesOut = price && spendNum > 0 ? spendNum / price : 0;
  const tokenSymbol = `t${underlying}c`;

  return (
    <div className="stack">
      <article className="panel holdings-head">
        <p className="kicker">
          <span>Testnet only · no value</span>
        </p>
        <h2>{ticker} stock vault</h2>
        <p className="muted">
          Members deposit USDC and get vault shares. They vote, weighted by those shares, to spend the USDC on {underlying}. Anyone can cash out their
          slice of the stock and USDC at any time, except while a vote they joined is still open.
        </p>
        <div className="holdings-stats">
          <span>
            <b>{usd(vault?.value ?? 0)}</b> vault value
          </span>
          <span>
            <b>{usd(vault?.usdc ?? 0)}</b> USDC
          </span>
          {(vault?.stocks ?? []).map((stock) => (
            <span key={stock.token}>
              <b>{shares(stock.shares)}</b> {stock.symbol} ({usd(stock.value)})
            </span>
          ))}
          <span>
            <b>{vault?.members.length ?? 0}</b> members
          </span>
        </div>
      </article>

      {myAddress ? (
        <article className="panel holdings-head">
          <h2>You</h2>
          <div className="holdings-stats">
            <span>
              <b>{myPct.toFixed(1)}%</b> of the vault
            </span>
            <span>
              <b>{usd((vault?.value ?? 0) * (myPct / 100))}</b> your slice
            </span>
            <span>
              <b>{usd(me?.usdc ?? 0)}</b> test USDC in your wallet
            </span>
          </div>
          <form
            className="row-form"
            onSubmit={(event) => {
              event.preventDefault();
              act({ kind: "deposit", ticker, dollars: Number(deposit) });
            }}
          >
            <label>
              Deposit test USDC
              <input inputMode="decimal" value={deposit} onChange={(event) => setDeposit(event.target.value.replace(/[^\d.]/g, ""))} />
            </label>
            <button type="submit" className="btn btn-lime" disabled={busy || !(Number(deposit) > 0)}>
              Deposit
            </button>
          </form>
          <p className="fine">
            Need test USDC? Get it free on Base Sepolia from{" "}
            <a href="https://faucet.circle.com" target="_blank" rel="noreferrer">
              faucet.circle.com
            </a>
            . The first deposit asks for two approvals: USDC spending, then the deposit.
          </p>
          {myShares > 0 ? (
            <div className="holdings-actions">
              <button type="button" className="btn btn-ghost" disabled={busy || locked > 0} onClick={() => act({ kind: "cashOut", ticker })}>
                Cash out my slice
              </button>
              {locked ? <span className="muted">Locked until your vote closes ({timeLeft(locked - now)})</span> : null}
            </div>
          ) : null}
        </article>
      ) : (
        <article className="panel">
          <button type="button" className="btn btn-lime" onClick={onConnect}>
            Connect to use the vault
          </button>
        </article>
      )}

      {myShares > 0 ? (
        <form
          className="panel row-form"
          onSubmit={(event) => {
            event.preventDefault();
            act({ kind: "propose", ticker, underlying, dollars: spendNum, shares: sharesOut, minutes });
          }}
        >
          <label>
            Propose a buy: USDC to spend on {underlying}
            <input inputMode="decimal" placeholder={`up to ${vault?.usdc ?? 0}`} value={spend} onChange={(event) => setSpend(event.target.value.replace(/[^\d.]/g, ""))} />
          </label>
          <label>
            Vote length
            <select value={minutes} onChange={(event) => setMinutes(Number(event.target.value))}>
              <option value={10}>10 minutes</option>
              <option value={60}>1 hour</option>
              <option value={1440}>1 day</option>
              <option value={4320}>3 days</option>
            </select>
          </label>
          <button type="submit" className="btn btn-lime" disabled={busy || !price || spendNum <= 0 || spendNum > (vault?.usdc ?? 0)}>
            Propose buy
          </button>
          <p className="fine">
            {price ? `≈ ${shares(sharesOut)} ${tokenSymbol} at ${usd(price)} each, the live price now. Voters approve this price with their vote.` : `No live price for ${underlying} right now.`}
          </p>
        </form>
      ) : null}

      <article className="panel">
        <h2>Buy votes</h2>
        {(vault?.buys ?? []).length === 0 ? <p className="muted">No buy votes yet.</p> : null}
        <ul className="stack">
          {(vault?.buys ?? []).map((buy) => {
            const open = now < buy.closesAt;
            const cast = buy.yes + buy.no;
            const pct = (n: number) => (buy.weightTotal > 0 ? Math.min(100, (n / buy.weightTotal) * 100) : 0);
            const voted = me?.voted?.[buy.id];
            const status = buy.executed ? "Bought" : open ? `Open · ${timeLeft(buy.closesAt - now)} left` : buy.passed ? "Passed · ready to buy" : "Did not pass";
            return (
              <li key={buy.id} className="vault-buy">
                <div className="vote-meta">
                  <strong>
                    #{buy.id + 1}: {usd(buy.usdc)} → {shares(buy.shares)} t{buy.underlying}c
                  </strong>
                  <span>{status}</span>
                </div>
                <div className="vote-bar" title="Yes">
                  <i style={{ width: `${pct(buy.yes)}%` }} />
                </div>
                <p className="fine">
                  Yes {pct(buy.yes).toFixed(0)}% · No {pct(buy.no).toFixed(0)}% · Turnout {pct(cast).toFixed(0)}% (needs over 50%)
                </p>
                <div className="holdings-actions">
                  {open && myShares > 0 && !voted ? (
                    <>
                      <button type="button" className="btn btn-lime" disabled={busy} onClick={() => act({ kind: "vote", ticker, buyId: buy.id, yes: true })}>
                        Vote yes
                      </button>
                      <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => act({ kind: "vote", ticker, buyId: buy.id, yes: false })}>
                        Vote no
                      </button>
                    </>
                  ) : null}
                  {open && voted ? <span className="muted">You voted</span> : null}
                  {!open && !buy.executed && buy.passed && myAddress ? (
                    <button type="button" className="btn btn-lime" disabled={busy} onClick={() => act({ kind: "execute", ticker, buyId: buy.id })}>
                      Buy {buy.underlying} now
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      </article>
    </div>
  );
}

function timeLeft(seconds: number): string {
  if (seconds <= 0) return "0s";
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${s}s`;
  return `${s}s`;
}

function SplitMeter({ label, value }: { label: string; value: number }) {
  return (
    <div className="meter">
      <div>
        <span>{label}</span>
        <b>{value}%</b>
      </div>
      <div className="meter-track">
        <i style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

function Socials({ club }: { club: NonNullable<ReturnType<typeof findClub>> }) {
  const links = [
    ["Telegram", socialHref("telegram", club.telegram)],
    ["X", socialHref("x", club.xHandle)],
    ["Discord", socialHref("discord", club.discord)],
  ].filter((item): item is [string, string] => Boolean(item[1]));
  if (links.length === 0) return null;
  return (
    <p className="socials">
      {links.map(([label, href]) => (
        <a key={label} href={href} target="_blank" rel="noreferrer">
          {label}
        </a>
      ))}
    </p>
  );
}

function StockField({
  symbol,
  ticker,
  telegramLinked,
  discordLinked,
  minutes,
  kind,
  founder,
}: {
  symbol: string | null;
  ticker: string;
  telegramLinked: boolean;
  discordLinked: boolean;
  minutes: number;
  kind: string;
  founder: boolean;
}) {
  const requestTelegram = useStock((s) => s.telegramCode);
  const requestDiscord = useStock((s) => s.discordCode);
  const savePrefs = useStock((s) => s.saveNewsPrefs);
  const [desk, setDesk] = useState<{
    price: string | null;
    change: string | null;
    loss: boolean;
    up: boolean | null;
    news: { id: string; title: string; publisher: string; link: string }[];
    telegram: "off" | "waiting" | "linked";
    discord: "off" | "waiting" | "linked";
  } | null>(null);
  const [telegramCode, setTelegramCode] = useState<string | null>(null);
  const [telegramUrl, setTelegramUrl] = useState<string | null>(null);
  const [discordCode, setDiscordCode] = useState<string | null>(null);
  const [discordUrl, setDiscordUrl] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [every, setEvery] = useState(String(minutes || 5));
  const [newsKind, setNewsKind] = useState(kind || "all");
  const telegramOn = telegramLinked || desk?.telegram === "linked";
  const discordOn = discordLinked || desk?.discord === "linked";

  useEffect(() => {
    if (!symbol) return;
    const prefix = window.location.pathname.match(/^\/hds-[a-z0-9]+-\d+-[a-z0-9]+/i)?.[0] ?? "";
    const url = `${prefix}/api/news?symbol=${encodeURIComponent(symbol)}&ticker=${encodeURIComponent(ticker)}`;
    let cancel = false;
    void fetch(url)
      .then((response) => response.json())
      .then((data) => {
        if (!cancel) setDesk(data);
      })
      .catch(() => undefined);
    return () => {
      cancel = true;
    };
  }, [symbol, ticker]);

  return (
    <section className="panel stock-field">
      <header className="section-head">
        <h2>{symbol ? `${symbol} field` : "Stock field"}</h2>
        {desk?.price ? (
          <strong className={desk.loss ? "down" : "up"}>
            {desk.loss ? "Loss" : "Gain"} {desk.price} {desk.change}
          </strong>
        ) : null}
      </header>
      {!symbol ? <p className="muted">Pair this club with a stock to see its move and news here.</p> : null}
      {symbol && !desk ? <p className="muted">Loading the move and the news.</p> : null}
      {desk && symbol && !desk.price && desk.news.length === 0 ? <p className="muted">No quote or news for {symbol} right now.</p> : null}
      {desk && desk.news.length > 0 ? (
        <ul className="news-list">
          {desk.news.map((item) => (
            <li key={item.id}>
              <a href={item.link} target="_blank" rel="noreferrer">
                {item.title}
              </a>
              <small>{item.publisher}</small>
            </li>
          ))}
        </ul>
      ) : null}
      {telegramOn || discordOn ? (
        <p className="muted">
          Headlines go to {telegramOn && discordOn ? "Telegram and Discord" : telegramOn ? "Telegram" : "Discord"} on their own. A gain and a loss both go.
        </p>
      ) : null}
      {founder ? (
        <div className="telegram-lock">
          <p className="muted">You choose where news goes, how often, and what kind. Telegram, Discord, or both. Only the club creator can change this. Each code lasts 10 minutes.</p>
          <label>
            Send every
            <input value={every} onChange={(event) => setEvery(event.target.value.replace(/[^0-9]/g, "").slice(0, 3))} inputMode="numeric" />
            <small>minutes. 5 is the shortest.</small>
          </label>
          <label>
            What to send
            <select value={newsKind} onChange={(event) => setNewsKind(event.target.value)}>
              <option value="all">Headlines and the last move</option>
              <option value="headlines">Headlines only</option>
              <option value="moves">Last move only</option>
              <option value="gains">Gains only</option>
              <option value="losses">Losses only</option>
            </select>
          </label>
          <button
            type="button"
            className="btn btn-lime btn-slim"
            onClick={() => {
              void savePrefs(ticker, Number(every) || 5, newsKind).then((result) => {
                setCodeError(result.ok ? null : result.reason);
              });
            }}
          >
            Save news settings
          </button>
          <div className="hero-actions">
            <button
              type="button"
              className="btn btn-lime btn-slim"
              onClick={() => {
                void requestTelegram(ticker).then((result) => {
                  if (!result.ok || !result.code) {
                    setCodeError(result.ok ? "No code came back." : result.reason);
                    return;
                  }
                  setCodeError(null);
                  setTelegramUrl(result.message || null);
                  setTelegramCode(result.code);
                });
              }}
            >
              {telegramCode ? "New Telegram code" : "Add Telegram"}
            </button>
            <button
              type="button"
              className="btn btn-white btn-slim"
              onClick={() => {
                void requestDiscord(ticker).then((result) => {
                  if (!result.ok || !result.code) {
                    setCodeError(result.ok ? "No code came back." : result.reason);
                    return;
                  }
                  setCodeError(null);
                  setDiscordUrl(result.message || null);
                  setDiscordCode(result.code);
                });
              }}
            >
              {discordCode ? "New Discord code" : "Add Discord"}
            </button>
          </div>
          {telegramCode ? (
            <p className="muted">
              Telegram code <span className="link-code">{telegramCode}</span>. Send it to the bot in private, then add the bot to the group you want. News goes to that group.
            </p>
          ) : null}
          {telegramUrl ? (
            <a className="text-link" href={telegramUrl} target="_blank" rel="noreferrer">
              Open the Telegram bot
            </a>
          ) : null}
          {discordCode ? (
            <p className="muted">
              Discord code <span className="link-code">{discordCode}</span>. Invite the bot, open the channel you want, and type <strong>/link {discordCode}</strong> there. You pick the channel. News goes to that channel.
            </p>
          ) : null}
          {discordUrl ? (
            <a className="text-link" href={discordUrl} target="_blank" rel="noreferrer">
              Invite the Discord bot
            </a>
          ) : null}
          {codeError ? <p className="form-error">{codeError}</p> : null}
        </div>
      ) : (
        <p className="muted">Only the club creator can add Telegram or Discord.</p>
      )}
    </section>
  );
}
