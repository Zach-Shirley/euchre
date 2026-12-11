import { ACE, DECK, JACK, KING, SUITS, effectiveSuit, power, rankOf, suitOf, type Card, type Suit } from "../engine/cards";
import { TARGET, beats, discardCard, legalCards, makeCall, nextSeat, partnerOf, playCard, scoreHand, teamOf, trickWinner, type Call, type GameState, type Play, type Seat } from "../engine/game";
import { shuffleInPlace, type Rng } from "../engine/rng";
import { viewFor, type PlayerView } from "../engine/view";

export type Difficulty = "easy" | "normal" | "hard";

/** One bot move. The bot only ever receives its own PlayerView. */
export function botAct(s: GameState, difficulty: Difficulty, rng: Rng = Math.random): GameState {
  const seat = s.turn;
  const view = viewFor(s, seat);
  if (s.phase === "order" || s.phase === "name") return makeCall(s, seat, chooseCall(view, difficulty, rng));
  if (s.phase === "discard") return discardCard(s, seat, chooseDiscard(view.hand, view.trump!));
  if (s.phase === "playing") return playCard(s, seat, chooseCard(view, difficulty, rng));
  return s;
}

// ------------------------------------------------------------------ calling

/** Rough number of tricks this hand takes with `trump`. */
export function estimateTricks(hand: readonly Card[], trump: Suit): number {
  let est = 0;
  let trumps = 0;
  for (const c of hand) {
    const p = power(c, trump);
    if (p < 10) continue;
    trumps++;
    est += p === 20 ? 1 : p === 19 ? 0.85 : p === 15 ? 0.7 : p === 14 ? 0.6 : 0.45;
  }
  if (trumps >= 3) est += 0.3 * (trumps - 2);
  let voids = 0;
  for (const suit of SUITS) {
    if (suit === trump) continue;
    const cards = hand.filter((c) => effectiveSuit(c, trump) === suit);
    if (cards.length === 0) voids++;
    const top = Math.max(-1, ...cards.map(rankOf));
    if (top === ACE) est += cards.length === 1 ? 0.65 : 0.5;
    else if (top === KING && cards.length === 2) est += 0.2;
  }
  if (trumps >= 2) est += 0.2 * voids;
  return est;
}

/** What the upcard does to a call: good for the dealer's side, bad for the other. */
function upcardSwing(view: PlayerView): number {
  const worth = rankOf(view.up) === JACK ? 0.75 : rankOf(view.up) === ACE ? 0.5 : 0.35;
  if (view.dealer === view.seat) return 0;
  return view.dealer === partnerOf(view.seat) ? worth * 0.7 : -worth * 0.8;
}

/** The hand as it would be after ordering up: the dealer swaps the upcard in. */
function handIfOrdered(view: PlayerView): Card[] {
  if (view.dealer !== view.seat) return view.hand;
  const six = [...view.hand, view.up];
  const drop = chooseDiscard(six, suitOf(view.up));
  return six.filter((c) => c !== drop);
}

/** Within two points of winning, all five tricks with a partner is enough: never worth going alone. */
const aloneHelps = (view: PlayerView) => view.scores[teamOf(view.seat)] < TARGET - 2;

function heuristicCall(view: PlayerView, need: number, aloneNeed: number, noise: () => number): Call {
  if (!aloneHelps(view)) aloneNeed = Infinity;
  if (view.phase === "order") {
    const est = estimateTricks(handIfOrdered(view), suitOf(view.up)) + noise();
    return est + upcardSwing(view) >= need ? { type: "order", alone: est >= aloneNeed } : { type: "pass" };
  }
  let best: { suit: Suit; est: number } | null = null;
  for (const suit of SUITS) {
    if (suit === suitOf(view.up)) continue;
    const est = estimateTricks(view.hand, suit) + noise();
    if (!best || est > best.est) best = { suit, est };
  }
  if (view.canPass && best!.est < need) return { type: "pass" };
  return { type: "name", suit: best!.suit, alone: best!.est >= aloneNeed };
}

/** The steady call used by Normal bots and shown to the player as a suggestion. */
export function suggestCall(view: PlayerView): Call {
  return heuristicCall(view, 2.15, 4, () => 0);
}

const CALL_SAMPLES = 120;
/** Keeps a slow phone responsive: stop imagining deals after this long. */
const TIME_CAP_MS = 140;
const MIN_SAMPLES = 24;
/** What a Hard bot needs beyond passing before it calls, and beyond a plain call before it goes alone. Tuned in scripts/sim.ts. */
export const HARD = { callEdge: 0.1, aloneEdge: 0.3 };

function hardCall(view: PlayerView, rng: Rng): Call {
  const suits = view.phase === "order" ? [suitOf(view.up)] : SUITS.filter((s) => s !== suitOf(view.up));
  const hand = view.phase === "order" ? handIfOrdered(view) : view.hand;
  const options = suits.filter((suit) => estimateTricks(hand, suit) >= 1).flatMap((suit) => (aloneHelps(view) ? [false, true] : [false]).map((alone) => ({ suit, alone, ev: 0 })));
  const start = performance.now();
  let pass = 0;
  let n = 0;
  for (; n < CALL_SAMPLES && (n < MIN_SAMPLES || performance.now() - start < TIME_CAP_MS); n++) {
    const hands = likelyHands(view, rng);
    if (view.canPass) pass += playOutPass(view, hands);
    for (const o of options) o.ev += playOutCall(view, hands, o.suit, o.alone);
  }
  for (const o of options) o.ev = o.ev / n - (o.alone ? HARD.aloneEdge : 0);
  const best = options.length ? options.reduce((a, b) => (b.ev > a.ev ? b : a)) : null;
  if (view.canPass && (!best || best.ev < pass / n + HARD.callEdge)) return { type: "pass" };
  if (!best) return suggestCall(view);
  return view.phase === "order" ? { type: "order", alone: best.alone } : { type: "name", suit: best.suit, alone: best.alone };
}

function playOutCall(view: PlayerView, dealt: Card[][], trump: Suit, alone: boolean): number {
  const out = alone ? partnerOf(view.seat) : null;
  const hands = dealt.map((h) => [...h]);
  const seen = new Uint8Array(52);
  if (view.phase === "order" && view.dealer !== out) {
    const six = [...hands[view.dealer], view.up];
    const drop = chooseDiscard(six, trump);
    hands[view.dealer] = six.filter((c) => c !== drop);
  } else seen[view.up] = 1;
  return rollout({ hands, trump, maker: view.seat, out, trick: [], turn: nextSeat(view.dealer, out), seen, won: [0, 0] }, view.seat);
}

/** Imagines passing: everyone after this player calls the steady way on the sampled deal. */
function playOutPass(view: PlayerView, dealt: Card[][]): number {
  let v: PlayerView = view;
  for (;;) {
    const next = nextSeat(v.seat, null);
    if (v.seat === view.dealer) {
      if (v.phase === "name") return 0;
      v = { ...v, phase: "name" };
    }
    v = { ...v, seat: next, turn: next, hand: dealt[next], canPass: !(v.phase === "name" && next === view.dealer && view.rules.stickDealer) };
    const call = suggestCall(v);
    if (call.type === "pass") continue;
    return -playOutCall(v, dealt, call.type === "order" ? suitOf(view.up) : call.suit, call.alone) * (teamOf(next) === teamOf(view.seat) ? -1 : 1);
  }
}

export function chooseCall(view: PlayerView, difficulty: Difficulty, rng: Rng = Math.random): Call {
  if (difficulty === "hard") return hardCall(view, rng);
  if (difficulty === "normal") return suggestCall(view);
  return heuristicCall(view, 2.2, 4.4, () => (rng() - 0.5) * 1.6);
}

/** What to put down after taking the upcard: the lowest plain card, emptying a suit where it can. */
export function chooseDiscard(hand: readonly Card[], trump: Suit): Card {
  const cost = (c: Card) => {
    const p = power(c, trump);
    if (p >= 10) return 100 + p;
    const alone = hand.filter((x) => effectiveSuit(x, trump) === suitOf(c)).length === 1;
    return p + (rankOf(c) === ACE ? 6 : 0) - (alone ? 2.5 : 0);
  };
  return [...hand].sort((a, b) => cost(a) - cost(b))[0];
}

// ------------------------------------------------------------------ playing

interface PlayContext {
  hand: readonly Card[];
  seat: Seat;
  trump: Suit;
  maker: Seat;
  out: Seat | null;
  trick: readonly Play[];
  /** Cards known to be out of play: played ones and a turned-down upcard. */
  seen: Uint8Array;
}

/** No card still unseen beats this one in its own suit. */
function isBoss(card: Card, c: PlayContext): boolean {
  const suit = effectiveSuit(card, c.trump);
  const p = power(card, c.trump);
  for (const x of DECK) {
    if (c.seen[x] || effectiveSuit(x, c.trump) !== suit || power(x, c.trump) <= p) continue;
    if (!c.hand.includes(x)) return false;
  }
  return true;
}

/** The steady card play used by Normal bots, and by Hard bots to imagine the rest of a hand. */
function steadyCard(c: PlayContext): Card {
  const legal = legalCards(c.hand, c.trick, c.trump);
  if (legal.length === 1) return legal[0];
  const isTrump = (x: Card) => power(x, c.trump) >= 10;
  const low = (cards: readonly Card[]) => {
    const cost = (x: Card) => {
      const p = power(x, c.trump);
      if (p >= 10) return 20 + p;
      const single = c.hand.filter((y) => effectiveSuit(y, c.trump) === suitOf(x)).length === 1;
      return p + (rankOf(x) === ACE ? 4 : 0) - (single ? 1.5 : 0);
    };
    return cards.reduce((a, b) => (cost(b) < cost(a) ? b : a));
  };
  const high = (cards: readonly Card[]) => cards.reduce((a, b) => (power(b, c.trump) > power(a, c.trump) ? b : a));
  const cheap = (cards: readonly Card[]) => cards.reduce((a, b) => (power(b, c.trump) < power(a, c.trump) ? b : a));

  if (c.trick.length === 0) {
    const trumps = legal.filter(isTrump);
    const plain = legal.filter((x) => !isTrump(x));
    const bosses = plain.filter((x) => isBoss(x, c));
    const makers = teamOf(c.maker) === teamOf(c.seat);
    if (makers && trumps.length) {
      const top = high(trumps);
      // Pull trumps: from strength if you called, or straight away to help a partner who did.
      if (c.maker === c.seat ? (isBoss(top, c) && (trumps.length > 1 || !plain.length)) || trumps.length >= 3 : c.hand.length === 5) return top;
    }
    if (bosses.length) return bosses.reduce((a, b) => (countSuit(b) < countSuit(a) ? b : a));
    if (trumps.length && isBoss(high(trumps), c) && (trumps.length > 1 || c.hand.length <= 2)) return high(trumps);
    if (!plain.length) return high(trumps);
    const singles = plain.filter((x) => countSuit(x) === 1);
    return singles.length && trumps.length ? low(singles) : high(plain);
  }

  const bestSeat = trickWinner(c.trick, c.trump);
  const best = c.trick.find((p) => p.seat === bestSeat)!.card;
  const winners = legal.filter((x) => beats(x, best, c.trump));
  if (!winners.length) return low(legal);
  const last = c.trick.length === (c.out === null ? 3 : 2);
  const partnerWinning = bestSeat === partnerOf(c.seat);
  if (last) return partnerWinning ? low(legal) : cheap(winners);
  if (partnerWinning && (isTrump(best) || isBoss(best, c) || power(best, c.trump) >= 4)) return low(legal);
  // Following suit with a card that can be beaten: save it, unless it's the last chance for our side.
  const led = effectiveSuit(c.trick[0].card, c.trump);
  if (effectiveSuit(legal[0], c.trump) === led && led !== c.trump) {
    const boss = winners.find((x) => isBoss(x, c));
    if (boss !== undefined) return boss;
    return c.trick.length >= 2 ? high(winners) : low(legal);
  }
  return cheap(winners);

  function countSuit(x: Card) {
    const s = effectiveSuit(x, c.trump);
    return c.hand.filter((y) => effectiveSuit(y, c.trump) === s).length;
  }
}

/** Easy bots grab any trick they can, even their partner's, and don't count cards. */
function easyCard(view: PlayerView, rng: Rng): Card {
  const pick = (cards: readonly Card[]) => cards[Math.floor(rng() * cards.length)];
  if (view.trick.length === 0 || rng() < 0.25) return pick(view.legal);
  const bestSeat = trickWinner(view.trick, view.trump);
  const best = view.trick.find((p) => p.seat === bestSeat)!.card;
  const byPower = [...view.legal].sort((a, b) => power(a, view.trump) - power(b, view.trump));
  return byPower.some((c) => beats(c, best, view.trump)) ? byPower[byPower.length - 1] : byPower[0];
}

function seenCards(view: PlayerView): Uint8Array {
  const seen = new Uint8Array(52);
  for (const p of [...view.tricks.flatMap((t) => t.plays), ...view.trick]) seen[p.card] = 1;
  if (!view.pickedUp) seen[view.up] = 1;
  if (view.discard !== null) seen[view.discard] = 1;
  return seen;
}

const PLAY_SAMPLES = 120;

function hardCard(view: PlayerView, rng: Rng): Card {
  if (view.legal.length === 1) return view.legal[0];
  const seen = seenCards(view);
  const steady = steadyCard({ hand: view.hand, seat: view.seat, trump: view.trump!, maker: view.maker!, out: view.out, trick: view.trick, seen });
  const won: [number, number] = [0, 0];
  for (const t of view.tricks) won[teamOf(t.winner)]++;
  const totals = view.legal.map(() => 0);
  const start = performance.now();
  let n = 0;
  for (; n < PLAY_SAMPLES && (n < MIN_SAMPLES || performance.now() - start < TIME_CAP_MS); n++) {
    const hands = likelyHands(view, rng);
    view.legal.forEach((card, k) => {
      const w: World = { hands: hands.map((h) => [...h]), trump: view.trump!, maker: view.maker!, out: view.out, trick: [...view.trick], turn: view.seat, seen: seen.slice(), won: [won[0], won[1]] };
      step(w, card);
      totals[k] += rollout(w, view.seat);
    });
  }
  // Close calls go to the steady choice: the samples are only an estimate.
  const bestTotal = Math.max(...totals);
  const steadyTotal = totals[view.legal.indexOf(steady)];
  return steadyTotal >= bestTotal - n * 0.03 ? steady : view.legal[totals.indexOf(bestTotal)];
}

export function chooseCard(view: PlayerView, difficulty: Difficulty, rng: Rng = Math.random): Card {
  if (difficulty === "easy") return easyCard(view, rng);
  if (difficulty === "hard") return hardCard(view, rng);
  return steadyCard({ hand: view.hand, seat: view.seat, trump: view.trump!, maker: view.maker!, out: view.out, trick: view.trick, seen: seenCards(view) });
}

// ------------------------------------------------------------------ imagining the hidden cards

/** Deals the cards this player can't see at random, respecting suits players have shown out of. */
export function sampleHands(view: PlayerView, rng: Rng): Card[][] {
  const seen = seenCards(view);
  if (view.phase === "order" || view.phase === "name") seen[view.up] = 1;
  for (const c of view.hand) seen[c] = 1;
  const counts = view.handCounts.map((n, s) => (s === view.seat || s === view.out ? 0 : n));
  const fixed: Card[][] = [[], [], [], []];
  // The dealer was seen taking the upcard; assume it's still in hand until it's played.
  if (view.pickedUp && view.dealer !== view.seat && view.dealer !== view.out && !seen[view.up] && counts[view.dealer] > 0) {
    fixed[view.dealer].push(view.up);
    counts[view.dealer]--;
    seen[view.up] = 1;
  }
  const voids: boolean[][] = [0, 1, 2, 3].map(() => [false, false, false, false]);
  if (view.trump !== null) {
    for (const plays of [...view.tricks.map((t) => t.plays), view.trick]) {
      if (!plays.length) continue;
      const led = effectiveSuit(plays[0].card, view.trump);
      for (const p of plays) if (effectiveSuit(p.card, view.trump) !== led) voids[p.seat][led] = true;
    }
  }
  const unseen = DECK.filter((c) => !seen[c]);
  for (let attempt = 0; ; attempt++) {
    const strict = attempt < 30;
    const pool = shuffleInPlace([...unseen], rng);
    const hands = fixed.map((h) => [...h]);
    hands[view.seat] = [...view.hand];
    const order = [0, 1, 2, 3].filter((s) => counts[s] > 0).sort((a, b) => voids[b].filter(Boolean).length - voids[a].filter(Boolean).length);
    let ok = true;
    for (const s of order) {
      for (let k = 0; k < counts[s]; k++) {
        const i = pool.findIndex((c) => !strict || !voids[s][effectiveSuit(c, view.trump)]);
        if (i < 0) {
          ok = false;
          break;
        }
        hands[s].push(pool.splice(i, 1)[0]);
      }
      if (!ok) break;
    }
    if (ok) return hands;
  }
}

/** A sampled deal that fits the calling so far: players who passed had no clear call, and the caller has some strength. */
function likelyHands(view: PlayerView, rng: Rng): Card[][] {
  const upSuit = suitOf(view.up);
  let hands = sampleHands(view, rng);
  for (let attempt = 0; attempt < 8; attempt++) {
    const odd = view.calls.some(({ seat, round, call }) => {
      if (seat === view.seat || seat === view.out) return false;
      // What they held when they called: what's left now, and what they've played since.
      const held = [...hands[seat]];
      for (const p of [...view.tricks.flatMap((t) => t.plays), ...view.trick]) if (p.seat === seat) held.push(p.card);
      if (call.type !== "pass") return estimateTricks(held, view.trump!) < 1.6;
      // A dealer who was ordered up afterwards no longer holds the hand they passed on.
      if (view.pickedUp && seat === view.dealer) return false;
      if (round === 1) return estimateTricks(held, upSuit) >= 2.7;
      return SUITS.some((suit) => suit !== upSuit && estimateTricks(held, suit) >= 2.6);
    });
    if (!odd) break;
    hands = sampleHands(view, rng);
  }
  return hands;
}

interface World {
  hands: Card[][];
  trump: Suit;
  maker: Seat;
  out: Seat | null;
  trick: Play[];
  turn: Seat;
  seen: Uint8Array;
  won: [number, number];
}

function step(w: World, card: Card) {
  const hand = w.hands[w.turn];
  hand.splice(hand.indexOf(card), 1);
  w.seen[card] = 1;
  w.trick.push({ seat: w.turn, card });
  if (w.trick.length === (w.out === null ? 4 : 3)) {
    w.turn = trickWinner(w.trick, w.trump);
    w.won[teamOf(w.turn)]++;
    w.trick = [];
  } else w.turn = nextSeat(w.turn, w.out);
}

/** Plays a sampled deal to the end and returns the points it's worth to `me`'s team. */
function rollout(w: World, me: Seat): number {
  while (w.won[0] + w.won[1] < 5) {
    step(w, steadyCard({ hand: w.hands[w.turn], seat: w.turn, trump: w.trump, maker: w.maker, out: w.out, trick: w.trick, seen: w.seen }));
  }
  const r = scoreHand(w.maker, w.out !== null, w.won[teamOf(w.maker)]);
  return r.team === teamOf(me) ? r.points : -r.points;
}
