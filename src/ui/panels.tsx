import { useEffect, useState, type ReactNode } from "react";
import { ACE, JACK, KING, NINE, QUEEN, SUIT_NAMES, SUIT_SYMBOLS, TEN, isRed, makeCard, sisterSuit, type Suit } from "../engine/cards";
import { TARGET, teamOf, type CompletedTrick, type HandResult, type Team } from "../engine/game";
import type { PlayerView } from "../engine/view";
import { PlayingCard, SuitIcon } from "./Card";
import { ScoreChart } from "./ScoreChart";
import { NAMES, POSITION_NAMES, bowerOf, teamName, type TableModel } from "./model";
import { getRecord } from "./record";

export function Dialog({ title, onClose, children, wide, className = "" }: { title: string; onClose?: () => void; children: ReactNode; wide?: boolean; className?: string }) {
  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className={`dialog ${wide ? "is-wide" : ""} ${className}`} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <h2>{title}</h2>
          {onClose && (
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            </button>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}

export function SuitMark({ suit, size = 14 }: { suit: Suit; size?: number }) {
  return (
    <span className={`suit-mark ${isRed(suit) ? "is-red" : ""}`} title={SUIT_NAMES[suit]}>
      <SuitIcon suit={suit} size={size} />
    </span>
  );
}

/** The seven trumps, highest first. */
export function TrumpLadder({ trump }: { trump: Suit }) {
  const cards = [makeCard(trump, JACK), makeCard(sisterSuit(trump), JACK), ...[ACE, KING, QUEEN, TEN, NINE].map((r) => makeCard(trump, r))];
  return (
    <div className="trump-ladder" role="img" aria-label={`Trumps, highest first: jack of ${SUIT_NAMES[trump]}, jack of ${SUIT_NAMES[sisterSuit(trump)]}, ace, king, queen, ten, nine of ${SUIT_NAMES[trump]}`}>
      {cards.map((c) => (
        <PlayingCard key={c} card={c} bower={bowerOf(c, trump)} className="ladder-card" />
      ))}
    </div>
  );
}

export function TrumpDialog({ trump, onClose }: { trump: Suit; onClose: () => void }) {
  const sister = sisterSuit(trump);
  return (
    <Dialog title={`${SUIT_SYMBOLS[trump]} ${SUIT_NAMES[trump][0].toUpperCase()}${SUIT_NAMES[trump].slice(1)} are trumps`} onClose={onClose}>
      <p className="dialog-sub">Highest to lowest. Any of these beats every other card.</p>
      <TrumpLadder trump={trump} />
      <div className="rules-text">
        <p>
          <strong>Right bower:</strong> J{SUIT_SYMBOLS[trump]}, the jack of trumps, is the best card.
        </p>
        <p>
          <strong>Left bower:</strong> J{SUIT_SYMBOLS[sister]}, the other {isRed(trump) ? "red" : "black"} jack, is second best. This hand it <em>is</em> one of the {SUIT_NAMES[trump]}: play it when {SUIT_NAMES[trump]} are led, and don't follow {SUIT_NAMES[sister]} with it.
        </p>
      </div>
    </Dialog>
  );
}

export function RulesDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="How to play" onClose={onClose} wide>
      <div className="rules-text">
        <p><strong>The idea:</strong> you and {NAMES[2]} (across the table) against {NAMES[1]} and {NAMES[3]}. Each hand is five cards and five tricks, from a 24-card deck (9 to ace). One team picks the trump suit and must win at least three tricks. First team to {TARGET} points wins.</p>
        <p><strong>The bowers:</strong> in the trump suit, the jacks move to the top. The jack of trumps is the <em>right bower</em>, the best card. The other jack of the same colour is the <em>left bower</em>, second best, and it counts as a trump, not as the suit printed on it. Say hearts are trumps:</p>
        <TrumpLadder trump={2} />
        <p><strong>Calling trumps:</strong> one card is turned up. Going round from the dealer's left, each player may make its suit trumps (<em>order it up</em>) or pass. If someone does, the dealer takes that card and puts one down. If all four pass, each player may instead name any other suit. If everyone passes again the hand is thrown in and the next player deals. With <em>stick the dealer</em>, the dealer has to name a suit instead.</p>
        <p><strong>Playing:</strong> the player left of the dealer leads. Follow the suit led if you can; otherwise play anything. The highest trump wins the trick, or the highest card of the suit led if nobody trumped.</p>
        <p><strong>Going alone:</strong> when you call trumps you may play without your partner, who sits out. Take all five and it's worth 4.</p>
        <table className="summary-table rules-table">
          <tbody>
            <tr><td>The callers take 3 or 4 tricks</td><td>1 point</td></tr>
            <tr><td>The callers take all 5</td><td>2 points</td></tr>
            <tr><td>All 5, going alone</td><td>4 points</td></tr>
            <tr><td>The callers take 2 or fewer (<em>euchred</em>)</td><td>2 to the other team</td></tr>
          </tbody>
        </table>
      </div>
    </Dialog>
  );
}

export const OUTCOME_TEXT: Record<HandResult["outcome"], string> = {
  made: "made it",
  march: "took all five",
  "alone-march": "took all five alone",
  euchre: "euchred"
};

export function ScoreSheet({ view, onClose }: { view: PlayerView; onClose: () => void }) {
  return (
    <Dialog title="Scoreboard" onClose={onClose} wide>
      <p className="dialog-sub">First team to {TARGET} wins.</p>
      <ScoreChart target={TARGET} series={([0, 1] as Team[]).map((t) => ({ label: teamName(t), totals: view.history.map((h) => h.totals[t]), you: t === 0 }))} />
      <div className="score-scroll">
        <table className="score-table">
          <thead>
            <tr>
              <th>Hand</th>
              <th className="call-cell">Called by</th>
              <th className="is-you">Us</th>
              <th>Them</th>
            </tr>
          </thead>
          <tbody>
            {view.history.map((h) => (
              <tr key={h.handNumber}>
                <td>{h.handNumber + 1}</td>
                <td className="call-cell">
                  {NAMES[h.maker]} <SuitMark suit={h.trump} size={12} />{h.alone ? " alone" : ""}
                  <span className="score-bid">{h.makerTricks} trick{h.makerTricks === 1 ? "" : "s"}, {OUTCOME_TEXT[h.outcome]}</span>
                </td>
                {([0, 1] as Team[]).map((t) => (
                  <td key={t}>
                    {h.team === t && <span className="score-delta">+{h.points}</span>}
                    <span className="score-total">{h.totals[t]}</span>
                  </td>
                ))}
              </tr>
            ))}
            {view.history.length === 0 && (
              <tr><td colSpan={4} className="muted center">No hands finished yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </Dialog>
  );
}

export function LastTrickDialog({ trick, trump, onClose }: { trick: CompletedTrick; trump: Suit | null; onClose: () => void }) {
  return (
    <Dialog title="Last trick" onClose={onClose}>
      <div className="last-trick-grid">
        {trick.plays.map((p) => (
          <div key={p.card} className={`last-slot slot-${POSITION_NAMES[p.seat]} ${p.seat === trick.winner ? "is-winner" : ""}`}>
            <PlayingCard card={p.card} bower={bowerOf(p.card, trump)} className="last-card" />
            <span>{NAMES[p.seat]}{p.seat === trick.leader ? " · led" : ""}</span>
          </div>
        ))}
      </div>
      <p className="last-trick-caption">{NAMES[trick.winner]} took the trick</p>
    </Dialog>
  );
}

/** A plain sentence about how the hand went. */
export function resultLine(h: HandResult): string {
  const who = h.maker === 0 ? "You" : NAMES[h.maker];
  const side = teamOf(h.maker) === 0 ? "your" : "their";
  const tricks = `${h.makerTricks} trick${h.makerTricks === 1 ? "" : "s"}`;
  if (h.outcome === "euchre") return `${who} called ${SUIT_NAMES[h.trump]}${h.alone ? " alone" : ""} but ${side} team took only ${tricks}. Euchred!`;
  if (h.outcome === "alone-march") return `${who} went alone in ${SUIT_NAMES[h.trump]} and took all five.`;
  return `${who} called ${SUIT_NAMES[h.trump]}${h.alone ? " alone" : ""} and ${side} team took ${h.outcome === "march" ? "all five tricks" : tricks}.`;
}

function Totals({ totals, gained }: { totals: [number, number]; gained: HandResult }) {
  return (
    <div className="totals">
      {([0, 1] as Team[]).map((t) => (
        <div key={t} className={`total ${t === 0 ? "is-us" : ""}`}>
          <span className="team-label">{t === 0 ? "Your team" : "Opponents"}</span>
          <strong>{totals[t]}</strong>
          <span className={gained.team === t ? "pts-good" : "muted"}>{gained.team === t ? `+${gained.points}` : "+0"}</span>
        </div>
      ))}
    </div>
  );
}

export function HandSummaryDialog({ model }: { model: TableModel }) {
  const { view } = model;
  const h = view.history[view.history.length - 1];
  if (!h) return null;
  const good = h.team === 0;
  const title = h.outcome === "euchre" ? (good ? "You euchred them!" : "Euchred") : good ? (h.points > 1 ? "All five!" : "Made it") : h.points > 1 ? "They took all five" : "They made it";
  return (
    <Dialog title={title} className={good ? "is-good-hand" : ""}>
      <p className="result-line">
        <SuitMark suit={h.trump} size={18} /> {resultLine(h)}
      </p>
      <Totals totals={h.totals} gained={h} />
      <p className="dialog-sub center">First to {TARGET}. {NAMES[(h.dealer + 1) % 4] === "You" ? "You deal" : `${NAMES[(h.dealer + 1) % 4]} deals`} next.</p>
      <button className="primary-btn wide" onClick={model.nextHand} autoFocus>Deal next hand</button>
    </Dialog>
  );
}

const CONFETTI = Array.from({ length: 36 }, (_, i) => ({
  suit: (i % 4) as Suit,
  x: (i * 37) % 100,
  delay: ((i * 53) % 90) / 100,
  dur: 2.2 + ((i * 29) % 12) / 10,
  spin: ((i * 71) % 2 ? 1 : -1) * (180 + ((i * 17) % 360)),
  size: 12 + ((i * 13) % 14)
}));

function Confetti() {
  return (
    <div className="confetti" aria-hidden="true">
      {CONFETTI.map((c, i) => (
        <span key={i} className={isRed(c.suit) ? "is-red" : ""} style={{ left: `${c.x}%`, animationDelay: `${c.delay}s`, animationDuration: `${c.dur}s`, "--spin": `${c.spin}deg` } as React.CSSProperties}>
          <SuitIcon suit={c.suit} size={c.size} />
        </span>
      ))}
    </div>
  );
}

export function GameOverDialog({ model }: { model: TableModel }) {
  const { view, difficulty } = model;
  const won = view.winner === 0;
  const last = view.history[view.history.length - 1];
  const ours = view.history.filter((h) => teamOf(h.maker) === 0);
  const euchres = view.history.filter((h) => h.outcome === "euchre");
  const [sheet, setSheet] = useState(false);
  const level = getRecord().byLevel[difficulty];
  if (sheet) return <ScoreSheet view={view} onClose={() => setSheet(false)} />;
  return (
    <Dialog title={won ? "Your team wins!" : "Wren and Tamsin win"} className="gameover-dialog">
      {won && <Confetti />}
      <div className="final-score">
        <span className={won ? "is-win" : ""}>{view.scores[0]}</span>
        <small>to</small>
        <span className={won ? "" : "is-win"}>{view.scores[1]}</span>
      </div>
      {last && <p className="result-line center">Last hand: {resultLine(last)}</p>}
      <p className="dialog-sub center">
        {view.history.length} hands · your team called {ours.length}, made {ours.filter((h) => h.outcome !== "euchre").length} · euchred them {euchres.filter((h) => h.team === 0).length}, euchred {euchres.filter((h) => h.team === 1).length}
        <br />
        {difficulty[0].toUpperCase() + difficulty.slice(1)} opponents: {level.wins} win{level.wins === 1 ? "" : "s"} in {level.games} ·{" "}
        <button className="link-btn" onClick={() => setSheet(true)}>Full scoreboard</button>
      </p>
      <div className="dialog-actions">
        <button className="primary-btn" onClick={model.newGame}>Play again</button>
        <button className="secondary-btn" onClick={model.leave}>Main menu</button>
      </div>
    </Dialog>
  );
}

const pct = (a: number, b: number) => (b === 0 ? undefined : `${Math.round((100 * a) / b)}%`);

export function RecordDialog({ onClose }: { onClose: () => void }) {
  const r = getRecord();
  const tiles: [string, string, string?][] = [
    ["Games", String(r.games), `${r.hands} hands`],
    ["Wins", String(r.wins), pct(r.wins, r.games)],
    ["Win streak", String(r.streak), `best ${r.bestStreak}`],
    ["Calls made", `${r.made}/${r.called}`, pct(r.made, r.called)],
    ["Times you euchred them", String(r.euchres)],
    ["Your loners swept", `${r.lonersSwept}/${r.loners}`]
  ];
  return (
    <Dialog title="Your record" onClose={onClose} wide>
      <p className="dialog-sub">Kept on this device. A game counts when it ends.</p>
      <div className="record-tiles">
        {tiles.map(([label, value, sub]) => (
          <div key={label} className="record-tile">
            <span className="record-label">{label}</span>
            <strong className="record-value">{value}</strong>
            {sub && <span className="record-sub">{sub}</span>}
          </div>
        ))}
      </div>
      <table className="summary-table record-levels">
        <thead><tr><th>Opponents</th><th>Games</th><th>Wins</th></tr></thead>
        <tbody>
          {(["easy", "normal", "hard"] as const).map((l) => (
            <tr key={l}>
              <td>{l[0].toUpperCase() + l.slice(1)}</td>
              <td>{r.byLevel[l].games}</td>
              <td>{r.byLevel[l].wins}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Dialog>
  );
}
