import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { suggestCall } from "../bots/bots";
import { SUITS, SUIT_NAMES, SUIT_SYMBOLS, SUIT_TITLES, cardName, effectiveSuit, leftBower, suitOf, type Card, type Suit } from "../engine/cards";
import { teamOf, type Call, type CallEntry, type CompletedTrick, type Play, type Seat, type Team } from "../engine/game";
import type { PlayerView } from "../engine/view";
import { PlayingCard, SuitIcon } from "./Card";
import { NAMES, POSITION_NAMES, bowerOf, displaySort, isPartner, type TableModel } from "./model";
import { GameOverDialog, HandSummaryDialog, LastTrickDialog, ScoreSheet, SuitMark, TrumpDialog } from "./panels";
import { CoachTip, useCoach } from "./coach";
import { isMuted, onSoundChange, setMuted, sfx } from "./sound";
import { TRICK_PAUSE_MS } from "./useLocalGame";

const COLLECT_AFTER_MS = 980;
const YOU: Seat = 0;

function useMedia(query: string) {
  const [on, setOn] = useState(() => window.matchMedia?.(query).matches);
  useEffect(() => {
    const m = window.matchMedia?.(query);
    if (!m) return;
    const change = () => setOn(m.matches);
    change();
    m.addEventListener("change", change);
    return () => m.removeEventListener("change", change);
  }, [query]);
  return on;
}

/** Why a card the player tapped can't be played. */
function illegalHint(view: PlayerView, card: Card): string {
  if (view.phase !== "playing") return "";
  if (view.out === YOU) return `${NAMES[2]} is going alone, so you sit this hand out.`;
  if (view.turn !== YOU) return "Wait for your turn.";
  const led = effectiveSuit(view.trick[0].card, view.trump);
  if (view.trump !== null && card === leftBower(view.trump)) {
    return `J${SUIT_SYMBOLS[suitOf(card)]} is the left bower, so it's a ${SUIT_NAMES[view.trump].slice(0, -1)} this hand. Follow ${SUIT_SYMBOLS[led]}.`;
  }
  if (view.trump !== null && led === view.trump && suitOf(view.trick[0].card) !== led) {
    return `The left bower was led, and it counts as ${SUIT_SYMBOLS[led]}. Play a ${SUIT_SYMBOLS[led]}.`;
  }
  return `You must follow suit: play a ${SUIT_SYMBOLS[led]}.`;
}

function callText(entry: CallEntry): string {
  const { call } = entry;
  if (call.type === "pass") return "Pass";
  return (call.type === "order" ? "Yes" : SUIT_SYMBOLS[call.suit]) + (call.alone ? " alone" : "");
}

export function Table({ model, onMenu }: { model: TableModel; onMenu: () => void }) {
  const { view } = model;
  const [hold, setHold] = useState<{ trick: CompletedTrick; index: number; collecting: boolean } | null>(null);
  const [panel, setPanel] = useState<null | "scores" | "last" | "trump">(null);
  const [hint, setHint] = useState<string | null>(null);
  const [muted, setMutedState] = useState(isMuted());
  useEffect(() => onSoundChange(() => setMutedState(isMuted())), []);
  const [dealing, setDealing] = useState(true);
  const [moment, setMoment] = useState<{ id: number; text: string; tone: "good" | "bad" | "info" } | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const holdTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const prev = useRef<PlayerView | null>(null);
  // Touch screens get tap-to-select, tap-again-to-play; a mouse plays on the first click.
  const coarse = useMedia("(pointer: coarse)");
  const narrow = useMedia("(max-width: 640px)");
  const [selected, setSelected] = useState<Card | null>(null);
  const flickStart = useRef<{ x: number; y: number; card: Card } | null>(null);
  const suppressClick = useRef(false);
  /** The suit being considered in round two, so your hand can show its bowers. */
  const [considering, setConsidering] = useState<Suit | null>(null);
  const coach = useCoach();

  const later = (fn: () => void, ms: number) => void timers.current.push(setTimeout(fn, ms));
  useEffect(
    () => () => {
      timers.current.forEach(clearTimeout);
      holdTimers.current.forEach(clearTimeout);
    },
    []
  );

  const panFor = (seat: Seat) => (POSITION_NAMES[seat] === "left" ? -0.55 : POSITION_NAMES[seat] === "right" ? 0.55 : 0);

  function flash(text: string, tone: "good" | "bad" | "info", delay = 0) {
    const id = Date.now() + Math.random();
    later(() => setMoment({ id, text, tone }), delay);
    later(() => setMoment((m) => (m && m.id === id ? null : m)), delay + 1700);
  }
  function clearHold() {
    holdTimers.current.forEach(clearTimeout);
    holdTimers.current = [];
    setHold(null);
  }
  function startHold(trick: CompletedTrick, index: number) {
    clearHold();
    setHold({ trick, index, collecting: false });
    holdTimers.current.push(
      setTimeout(() => {
        setHold((h) => (h && h.index === index ? { ...h, collecting: true } : h));
        sfx.collect(panFor(trick.winner));
      }, COLLECT_AFTER_MS),
      setTimeout(() => setHold((h) => (h && h.index === index ? null : h)), TRICK_PAUSE_MS)
    );
  }

  // ---- reactions to state changes: animation holds, call-outs and sounds
  useEffect(() => {
    const before = prev.current;
    prev.current = view;
    if (before === view) return;
    if (!before) {
      sfx.deal();
      return;
    }
    if (before.dealId !== view.dealId || before.history.length > view.history.length) {
      clearHold();
      setDealing(true);
      setConsidering(null);
      sfx.deal();
      if (view.thrownIn && view.dealId > before.dealId) flash(`Everyone passed. New cards: ${view.dealer === YOU ? "you deal" : `${NAMES[view.dealer]} deals`}.`, "info");
      return;
    }
    if (view.calls.length > before.calls.length) {
      const { seat, call } = view.calls[view.calls.length - 1];
      if (call.type === "pass") sfx.select();
      else {
        sfx.broken();
        const verb = call.type === "order" ? (seat === view.dealer ? (seat === YOU ? "pick it up" : "picks it up") : seat === YOU ? "order it up" : "orders it up") : `${seat === YOU ? "call" : "calls"} ${SUIT_NAMES[call.suit]}`;
        flash(`${NAMES[seat]} ${verb}${call.alone ? ", alone!" : ""}`, seat % 2 === 0 ? "good" : "info");
      }
      if (seat === YOU) coach.dismiss("call");
    }
    const count = (v: PlayerView) => v.tricks.reduce((n, t) => n + t.plays.length, 0) + v.trick.length;
    if (count(view) > count(before)) {
      const last = view.trick.length ? view.trick[view.trick.length - 1] : view.tricks[view.tricks.length - 1].plays.slice(-1)[0];
      sfx.card(panFor(last.seat));
      if (last.seat === YOU) coach.dismiss("play");
    }
    if (view.tricks.length > before.tricks.length) {
      startHold(view.tricks[view.tricks.length - 1], view.tricks.length - 1);
      const makers = teamOf(view.maker!);
      const lost = view.tricks.filter((t) => teamOf(t.winner) !== makers).length;
      const was = before.tricks.filter((t) => teamOf(t.winner) !== makers).length;
      const got = view.tricks.length - lost;
      if (lost === 3 && was === 2) {
        flash(makers === 0 ? "Your team is euchred" : "You've euchred them!", makers === 0 ? "bad" : "good", 350);
        later(() => (makers === 0 ? sfx.set() : sfx.nilMade()), 350);
      } else if (got === 3 && lost === was) {
        flash(makers === 0 ? "Three tricks: made it!" : "They've made it", makers === 0 ? "good" : "bad", 350);
        if (makers === 0) later(() => sfx.made(), 350);
      }
    } else if (view.trick.length > 0 && hold) clearHold();
    const mine = (v: PlayerView) => v.turn === YOU && v.phase !== "handOver" && v.phase !== "gameOver";
    if (mine(view) && !(mine(before) && before.phase === view.phase)) {
      later(() => sfx.turn(), view.tricks.length > before.tricks.length ? TRICK_PAUSE_MS : 150);
    }
    if (before.phase !== "gameOver" && view.phase === "gameOver") later(() => (view.winner === 0 ? sfx.win() : sfx.lose()), TRICK_PAUSE_MS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  useEffect(() => {
    if (!dealing) return;
    const id = setTimeout(() => setDealing(false), 900);
    return () => clearTimeout(id);
  }, [dealing, view.dealId]);

  useEffect(() => {
    if (!hint) return;
    const id = setTimeout(() => setHint(null), 3200);
    return () => clearTimeout(id);
  }, [hint]);

  // ---- derived display state
  const busy = hold !== null;
  const centerPlays: Play[] = hold ? hold.trick.plays : view.trick;
  const collectingTo = hold?.collecting ? POSITION_NAMES[hold.trick.winner] : null;
  const calling = view.phase === "order" || view.phase === "name";
  const discarding = view.phase === "discard" && view.turn === YOU;
  const canPlay = view.phase === "playing" && view.turn === YOU && !busy;
  const canAct = canPlay || discarding;
  const previewTrump = view.trump ?? (view.phase === "order" ? suitOf(view.up) : considering);
  const hand = useMemo(() => displaySort(view.hand, previewTrump), [view.hand, previewTrump]);
  const lastTrick = view.tricks.length ? view.tricks[view.tricks.length - 1] : null;

  useEffect(() => {
    setSelected(null);
    setHint(null);
  }, [view.turn, view.phase, view.tricks.length, view.dealId]);

  function commit(card: Card) {
    setSelected(null);
    setHint(null);
    if (discarding) model.discard(card);
    else model.play(card);
  }

  function onCardClick(card: Card) {
    if (suppressClick.current) return;
    if (canAct && view.legal.includes(card)) {
      if (!coarse || selected === card) commit(card);
      else {
        setSelected(card);
        setHint(null);
        sfx.tick();
      }
      return;
    }
    if (view.phase === "playing") {
      setHint(busy && view.out !== YOU ? "Collecting the trick…" : illegalHint(view, card));
      if (!busy) sfx.error();
    } else if (calling) setHint(view.turn === YOU ? "Settle trumps first." : "Trumps aren't settled yet.");
  }

  // Touch: flick a card upwards to play it in one go.
  const flick = {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType === "mouse") return;
      const el = (e.target as Element).closest<HTMLElement>("[data-card]");
      flickStart.current = el ? { x: e.clientX, y: e.clientY, card: Number(el.dataset.card) } : null;
    },
    onPointerUp: (e: React.PointerEvent) => {
      const st = flickStart.current;
      flickStart.current = null;
      if (!st || st.y - e.clientY < 48) return;
      suppressClick.current = true;
      setTimeout(() => (suppressClick.current = false), 0);
      if (canAct && view.legal.includes(st.card)) commit(st.card);
    },
    onPointerCancel: () => void (flickStart.current = null)
  };

  function status(): string {
    if (calling) return "";
    if (view.phase === "discard") {
      if (!discarding) return `${NAMES[view.turn]} takes the ${cardName(view.up)} and puts a card down…`;
      return selected !== null ? `Tap the ${cardName(selected)} again to put it down.` : `You took the ${cardName(view.up)}. Pick a card to put down.`;
    }
    if (view.phase === "playing") {
      if (canPlay && selected !== null) return `Tap the ${cardName(selected)} again to play it.`;
      if (busy) return `${NAMES[hold.trick.winner]} ${hold.trick.winner === YOU ? "take" : "takes"} the trick.`;
      if (view.turn === YOU) return view.trick.length === 0 ? "Your lead." : "Your turn.";
      if (view.out === YOU) return `${NAMES[2]} is going alone. You sit this one out.`;
      return `${NAMES[view.turn]} is thinking…`;
    }
    return "";
  }

  const tip = panel
    ? null
    : calling && view.turn === YOU && !coach.isSeen("call")
      ? "call"
      : view.phase === "playing" && !busy && view.trump !== null && view.out !== YOU && coach.isSeen("call") && !coach.isSeen("bowers")
        ? "bowers"
        : canPlay && coach.isSeen("bowers") && !coach.isSeen("play") && !(narrow && (hint !== null || selected !== null))
          ? "play"
          : null;

  const tipCard = tip && (
    <CoachTip
      key={tip}
      step={`Tip ${["call", "bowers", "play"].indexOf(tip) + 1} of 3`}
      title={tip === "call" ? "Choosing trumps" : tip === "bowers" ? "The two bowers" : "Playing a card"}
      onDismiss={() => coach.dismiss(tip)}
      onSkipAll={coach.dismissAll}
    >
      {tip === "call" && "Trumps beat every other suit. Call them if you're strong in that suit: your team then needs three of the five tricks, or the opponents score 2."}
      {tip === "bowers" && view.trump !== null && (
        <>
          With {SUIT_NAMES[view.trump]} as trumps, the best card is J{SUIT_SYMBOLS[view.trump]}, the right bower. Next is J{SUIT_SYMBOLS[suitOf(leftBower(view.trump))]}, the left bower: it counts as a {SUIT_NAMES[view.trump].slice(0, -1)} this hand. Both wear a gold badge.
        </>
      )}
      {tip === "play" && `Follow the suit led if you can. ${coarse ? "Tap a bright card, then tap it again (or flick it up)." : "Click a bright card to play it."} ${coarse ? "Tap" : "Click"} a dim one to see why it's blocked.`}
    </CoachTip>
  );

  return (
    <div className={`table-screen ${tip ? "has-tip" : ""}`}>
      <header className="topbar">
        <button className="icon-btn" onClick={onMenu} aria-label="Pause and menu">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M8 5v14M16 5v14" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></svg>
        </button>
        <div className="topbar-info">
          <span className="chip hide-narrow">Hand {view.handNumber + 1}</span>
          {view.trump !== null && (
            <button className="chip trump-chip" onClick={() => setPanel("trump")} aria-label={`${SUIT_NAMES[view.trump]} are trumps. Show the order of trumps.`}>
              <SuitMark suit={view.trump} size={15} /> <b>{SUIT_TITLES[view.trump]}</b> <span className="chip-q">?</span>
            </button>
          )}
        </div>
        <div className="topbar-actions">
          <button className="pill-btn" onClick={() => setPanel("last")} disabled={!lastTrick}>Last trick</button>
          <button className="pill-btn" onClick={() => setPanel("scores")}>Scores</button>
          <button className="icon-btn" onClick={() => setMuted(!muted)} aria-label={muted ? "Unmute sound" : "Mute sound"} aria-pressed={muted}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path d={muted ? "M4 9h4l5-4v14l-5-4H4zM17 9l4 6M21 9l-4 6" : "M4 9h4l5-4v14l-5-4H4zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"} stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </header>

      <TeamBoard view={view} onOpen={() => setPanel("scores")} />

      <main className="felt">
        {([1, 2, 3] as Seat[]).map((seat) => {
          const count = view.out === seat ? 0 : view.handCounts[seat];
          const toAct = view.turn === seat && !busy && view.phase !== "handOver" && view.phase !== "gameOver";
          return (
            <section key={seat} className={`opponent opponent-${POSITION_NAMES[seat]}`} aria-label={`${NAMES[seat]}'s seat`}>
              <div className={`opp-hand ${dealing ? "is-dealing" : ""}`} style={{ "--n": count } as React.CSSProperties} key={view.dealId}>
                {Array.from({ length: count }, (_, i) => (
                  <PlayingCard key={i} faceDown className="opp-card" style={{ "--i": i } as React.CSSProperties} />
                ))}
              </div>
              <SeatPlate seat={seat} view={view} toAct={toAct} />
            </section>
          );
        })}

        <div className={`trick ${collectingTo ? `collect-${collectingTo}` : ""}`} aria-label="Cards on the table" aria-live="polite">
          {centerPlays.map((p) => (
            <PlayingCard
              key={`${view.dealId}-${hold?.index ?? view.tricks.length}-${p.card}`}
              card={p.card}
              bower={bowerOf(p.card, view.trump)}
              className={`trick-card from-${POSITION_NAMES[p.seat]} ${hold && p.seat === hold.trick.winner ? "is-winning" : ""}`}
            />
          ))}
        </div>

        {calling && <CallPanel tip={narrow ? tipCard : null} view={view} considering={considering} onConsider={setConsidering} onCall={model.call} />}

        {moment && (
          <div key={moment.id} className={`moment is-${moment.tone}`} role="status">{moment.text}</div>
        )}

        {/* On a phone a tip sits in the call panel, or just above your hand: never over the score, the seats or the trick. */}
        {narrow && !calling && tipCard}

        <div className="self-plate">
          <SeatPlate seat={YOU} view={view} toAct={canAct} />
        </div>

        <div className="status-line" role="status">{(hint ?? status()) && <span>{hint ?? status()}</span>}</div>
      </main>

      <footer className={`me ${canAct ? "is-turn" : ""} ${view.out === YOU ? "is-out" : ""}`}>
        <div className={`hand ${dealing ? "is-dealing" : ""}`} style={{ "--n": hand.length } as React.CSSProperties} key={view.dealId} {...flick}>
          {hand.map((card, i) => {
            const playable = canAct && view.legal.includes(card);
            return (
              <PlayingCard
                key={card}
                card={card}
                bower={bowerOf(card, previewTrump)}
                onClick={() => onCardClick(card)}
                selected={selected === card}
                className={`hand-card ${playable ? "is-playable" : ""} ${canPlay && !playable ? "is-dim" : ""} ${discarding && card === view.up ? "is-fresh" : ""}`}
                style={{ "--i": i } as React.CSSProperties}
              />
            );
          })}
        </div>
      </footer>

      {!narrow && tipCard}
      {panel === "scores" && <ScoreSheet view={view} onClose={() => setPanel(null)} />}
      {panel === "last" && lastTrick && <LastTrickDialog trick={lastTrick} trump={view.trump} onClose={() => setPanel(null)} />}
      {panel === "trump" && view.trump !== null && <TrumpDialog trump={view.trump} onClose={() => setPanel(null)} />}
      {view.phase === "handOver" && !busy && !panel && <HandSummaryDialog model={model} />}
      {view.phase === "gameOver" && !busy && !panel && <GameOverDialog model={model} />}
    </div>
  );
}

/** Both teams' scores out of ten, and tricks this hand. */
function TeamBoard({ view, onOpen }: { view: PlayerView; onOpen: () => void }) {
  return (
    <button className="team-board" onClick={onOpen} aria-label={`Score: your team ${view.scores[0]}, opponents ${view.scores[1]}. Open the scoreboard.`}>
      {([0, 1] as Team[]).map((t) => {
        const taken = view.tricks.filter((x) => teamOf(x.winner) === t).length;
        const called = view.maker !== null && teamOf(view.maker) === t;
        return (
          <div key={t} className={`team-score ${t === 0 ? "is-us" : "is-them"}`}>
            <span className="team-label">{t === 0 ? "Your team" : "Opponents"}</span>
            <span className="team-names" aria-hidden="true">
              <span className="pips">
                {Array.from({ length: 10 }, (_, i) => (
                  <i key={i} className={i < view.scores[t] ? "is-on" : ""} />
                ))}
              </span>
            </span>
            <strong className="team-points">{view.scores[t]}<small>/10</small></strong>
            <span className="team-meta">
              {view.trump !== null && (
                <span className="team-progress" title={called ? "Tricks taken. This team called trumps and needs 3." : "Tricks taken. Three euchres the callers."}>
                  {taken} trick{taken === 1 ? "" : "s"}{called ? " · needs 3" : ""}
                </span>
              )}
            </span>
          </div>
        );
      })}
    </button>
  );
}

function CallPanel({ tip, view, considering, onConsider, onCall }: { tip: ReactNode; view: PlayerView; considering: Suit | null; onConsider: (s: Suit | null) => void; onCall: (c: Call) => void }) {
  const [alone, setAlone] = useState(false);
  const myTurn = view.turn === YOU;
  useEffect(() => setAlone(false), [view.dealId, view.phase]);
  const suggestion = useMemo(() => (myTurn ? suggestCall(view) : null), [view, myTurn]);
  const round = view.phase === "order" ? 1 : 2;
  const upSuit = suitOf(view.up);
  const order = [1, 2, 3, 4].map((k) => ((view.dealer + k) % 4) as Seat);
  const dealerName = view.dealer === YOU ? "you" : NAMES[view.dealer];
  const bid = suggestion === null ? "" : suggestion.type === "pass" ? "pass" : suggestion.type === "order" ? `make ${SUIT_NAMES[upSuit]} trumps` : `call ${SUIT_NAMES[suggestion.suit]}`;
  // Spell out any jack of yours that this call would turn into a bower.
  const maybe = round === 1 ? upSuit : considering;
  const bowers = view.hand.map((c) => ({ c, b: bowerOf(c, maybe) })).filter((x) => x.b).sort((x, y) => (x.b!.kind < y.b!.kind ? 1 : -1));
  const bowerNote = bowers.length ? `Your ${bowers.map(({ c, b }) => `J${SUIT_SYMBOLS[suitOf(c)]} would be the ${b!.kind} bower`).join(" and your ")}.` : "";
  const title = round === 1 ? `Make ${SUIT_NAMES[upSuit]} trumps?` : view.canPass ? "Name another suit?" : "You must name a suit";
  return (
    <div className={`bid-panel call-panel ${myTurn ? "" : "is-compact"}`}>
      {tip}
      <div className="call-top">
        <div className={`upcard ${round === 2 ? "is-down" : ""}`}>
          <PlayingCard card={view.up} faceDown={round === 2} className="upcard-card" />
          {round === 2 && <span className="upcard-was">was <SuitMark suit={upSuit} size={12} /></span>}
        </div>
        <div className="call-side">
          <h3>{myTurn ? title : round === 1 ? `${SUIT_TITLES[upSuit]} turned up` : "Turned down"}</h3>
          <ol className="bid-order" aria-label="Calls this round">
            {order.map((s) => {
              const entry = view.calls.find((c) => c.seat === s && c.round === round);
              return (
                <li key={s} className={`${s === view.turn ? "is-turn" : ""} ${s % 2 === 0 ? "is-us" : ""}`}>
                  <span className="bid-who">{NAMES[s]}</span>
                  <span className="bid-what">{entry ? callText(entry) : s === view.turn ? "…" : "–"}</span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
      {myTurn && (
        <>
          <p className="muted small call-explain">
            {round === 1
              ? `${view.dealer === YOU ? "You deal, so you'd take" : `${NAMES[view.dealer]} ${isPartner(view.dealer) ? "(your partner) " : ""}deals, so ${dealerName} would take`} this card${view.dealer === YOU ? " and put one down." : isPartner(view.dealer) ? "." : ": good for them."}`
              : `${view.canPass ? "" : "Everyone passed and you deal, so you can't. "}Pick the suit you're strongest in.`}{bowerNote && <strong> {bowerNote}</strong>}
          </p>
          {round === 2 && (
            <div className="suit-grid" role="radiogroup" aria-label="Suit to make trumps">
              {SUITS.filter((s) => s !== upSuit).map((s) => (
                <button key={s} role="radio" aria-checked={considering === s} className={`bid-btn suit-btn ${considering === s ? "is-on" : ""} ${suggestion?.type === "name" && suggestion.suit === s ? "is-suggested" : ""}`} onClick={() => onConsider(s)}>
                  <SuitMark suit={s} size={20} /> {SUIT_TITLES[s]}
                </button>
              ))}
            </div>
          )}
          {!tip && <label className="toggle alone-toggle">
            <input type="checkbox" checked={alone} onChange={(e) => setAlone(e.target.checked)} />
            <span>Go alone <small className="muted">(no partner; all five tricks scores 4)</small></span>
          </label>}
          <div className="call-buttons">
            {view.canPass && <button className="secondary-btn" onClick={() => onCall({ type: "pass" })}>Pass</button>}
            {round === 1 ? (
              <button className="primary-btn" onClick={() => onCall({ type: "order", alone })}>
                {view.dealer === YOU ? "Pick it up" : "Order it up"}{alone ? " alone" : ""}
              </button>
            ) : (
              <button className="primary-btn" disabled={considering === null} onClick={() => considering !== null && onCall({ type: "name", suit: considering, alone })}>
                {considering === null ? "Pick a suit" : `Call ${SUIT_NAMES[considering]}${alone ? " alone" : ""}`}
              </button>
            )}
          </div>
          <p className="muted small center">A bot would {bid} here.</p>
        </>
      )}
    </div>
  );
}

function SeatPlate({ seat, view, toAct }: { seat: Seat; view: PlayerView; toAct: boolean }) {
  const won = view.tricks.filter((t) => t.winner === seat).length;
  const round = view.phase === "name" ? 2 : 1;
  const calling = view.phase === "order" || view.phase === "name";
  const entry = calling ? view.calls.find((c) => c.seat === seat && c.round === round) : undefined;
  const line =
    view.out === seat ? "sits out" : calling ? (entry ? "passed" : toAct ? "deciding…" : "") : view.trump !== null ? `${won} trick${won === 1 ? "" : "s"}` : "";
  return (
    <div className={`plate ${toAct ? "is-acting" : ""} ${view.out === seat ? "is-away" : ""} ${seat % 2 === 0 ? "is-team-us" : "is-team-them"}`}>
      <div className="plate-avatar" aria-hidden="true"><span>{NAMES[seat][0]}</span></div>
      <div className="plate-text">
        <div className="plate-name">
          {NAMES[seat]}
          {isPartner(seat) && <span className="plate-tag" data-short="P" title="Your partner">partner</span>}
          {view.dealer === seat && <span className="plate-tag dealer" data-short="D" title="Dealer">D</span>}
          {view.maker === seat && view.trump !== null && (
            <span className="maker-tag" title={`Called trumps${view.alone ? ", alone" : ""}`}><SuitIcon suit={view.trump} size={11} />{view.alone ? " alone" : ""}</span>
          )}
        </div>
        <div className="plate-score">{line || " "}</div>
      </div>
    </div>
  );
}
