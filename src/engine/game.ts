import { DECK, SUITS, effectiveSuit, power, suitOf, type Card, type Suit } from "./cards";
import { makeRng, nextRandom, shuffleInPlace } from "./rng";

// Seats run clockwise; 0 and 2 are partners, 1 and 3 are partners.
export type Seat = 0 | 1 | 2 | 3;
export type Team = 0 | 1;
export const SEATS: readonly Seat[] = [0, 1, 2, 3];
export const TARGET = 10;

export const teamOf = (seat: Seat): Team => (seat % 2) as Team;
export const partnerOf = (seat: Seat): Seat => ((seat + 2) % 4) as Seat;
const leftOf = (seat: Seat): Seat => ((seat + 1) % 4) as Seat;

export interface HouseRules {
  /** If everyone passes twice, the dealer must name trumps instead of the hand being thrown in. */
  stickDealer: boolean;
}
export const DEFAULT_RULES: HouseRules = { stickDealer: false };

/**
 * order: round one, take the upcard's suit or pass. name: round two, name another suit or pass.
 * discard: the dealer has taken the upcard and must put a card down.
 */
export type Phase = "order" | "name" | "discard" | "playing" | "handOver" | "gameOver";

export type Call = { type: "pass" } | { type: "order"; alone: boolean } | { type: "name"; suit: Suit; alone: boolean };
export interface CallEntry {
  seat: Seat;
  round: 1 | 2;
  call: Call;
}

export interface Play {
  seat: Seat;
  card: Card;
}
export interface CompletedTrick {
  leader: Seat;
  plays: Play[];
  winner: Seat;
}

export type Outcome = "made" | "march" | "alone-march" | "euchre";
export interface HandResult {
  handNumber: number;
  dealer: Seat;
  maker: Seat;
  trump: Suit;
  alone: boolean;
  /** Tricks taken by the team that called trumps. */
  makerTricks: number;
  outcome: Outcome;
  team: Team;
  points: number;
  totals: [number, number];
}

export interface GameState {
  rules: HouseRules;
  seed: number;
  /** Counts every deal, thrown-in ones included. */
  dealId: number;
  /** Scored hands so far. */
  handNumber: number;
  /** The deal before this one was thrown in. */
  thrownIn: boolean;
  dealer: Seat;
  hands: Card[][];
  kitty: Card[];
  up: Card;
  phase: Phase;
  turn: Seat;
  calls: CallEntry[];
  trump: Suit | null;
  maker: Seat | null;
  alone: boolean;
  /** The dealer took the upcard into hand. */
  pickedUp: boolean;
  discard: Card | null;
  trick: Play[];
  tricks: CompletedTrick[];
  scores: [number, number];
  history: HandResult[];
  winner: Team | null;
}

/** The player who sits out because their partner is going alone. */
export function sitsOut(s: Pick<GameState, "alone" | "maker">): Seat | null {
  return s.alone && s.maker !== null ? partnerOf(s.maker) : null;
}

export function nextSeat(seat: Seat, out: Seat | null): Seat {
  const n = leftOf(seat);
  return n === out ? leftOf(n) : n;
}

export function legalCards(hand: readonly Card[], trick: readonly Play[], trump: Suit | null): Card[] {
  if (trick.length === 0) return [...hand];
  const led = effectiveSuit(trick[0].card, trump);
  const follow = hand.filter((c) => effectiveSuit(c, trump) === led);
  return follow.length ? follow : [...hand];
}

/** Does `a` beat `b`, with `b` currently winning? */
export function beats(a: Card, b: Card, trump: Suit | null): boolean {
  const sa = effectiveSuit(a, trump);
  const sb = effectiveSuit(b, trump);
  if (sa === sb) return power(a, trump) > power(b, trump);
  return sa === trump;
}

export function trickWinner(plays: readonly Play[], trump: Suit | null): Seat {
  let best = plays[0];
  for (const p of plays) if (beats(p.card, best.card, trump)) best = p;
  return best.seat;
}

export function scoreHand(maker: Seat, alone: boolean, makerTricks: number): { team: Team; points: number; outcome: Outcome } {
  const team = teamOf(maker);
  if (makerTricks < 3) return { team: (1 - team) as Team, points: 2, outcome: "euchre" };
  if (makerTricks < 5) return { team, points: 1, outcome: "made" };
  return alone ? { team, points: 4, outcome: "alone-march" } : { team, points: 2, outcome: "march" };
}

type Carry = Pick<GameState, "rules" | "seed" | "dealId" | "handNumber" | "thrownIn" | "dealer" | "scores" | "history">;

function deal(c: Carry): GameState {
  const [, seed] = nextRandom(c.seed);
  const deck = shuffleInPlace([...DECK], makeRng(seed));
  return {
    ...c,
    seed,
    hands: SEATS.map((s) => deck.slice(s * 5, s * 5 + 5)),
    up: deck[20],
    kitty: deck.slice(21),
    phase: "order",
    turn: leftOf(c.dealer),
    calls: [],
    trump: null,
    maker: null,
    alone: false,
    pickedUp: false,
    discard: null,
    trick: [],
    tricks: [],
    winner: null
  };
}

export function createGame(rules: HouseRules, seed: number): GameState {
  const [r, next] = nextRandom(seed);
  return deal({ rules, seed: next, dealId: 0, handNumber: 0, thrownIn: false, dealer: Math.floor(r * 4) as Seat, scores: [0, 0], history: [] });
}

export function nextHand(s: GameState): GameState {
  if (s.phase !== "handOver") throw new Error("The hand isn't over.");
  return deal({ ...s, dealId: s.dealId + 1, handNumber: s.handNumber + 1, thrownIn: false, dealer: leftOf(s.dealer) });
}

/** The dealer can't pass a second time under "stick the dealer". */
export function mayPass(s: Pick<GameState, "phase" | "turn" | "dealer" | "rules">): boolean {
  return !(s.phase === "name" && s.turn === s.dealer && s.rules.stickDealer);
}

export function makeCall(s: GameState, seat: Seat, call: Call): GameState {
  if (s.phase !== "order" && s.phase !== "name") throw new Error("Trumps are already settled.");
  if (s.turn !== seat) throw new Error("Not your turn to call.");
  const round = s.phase === "order" ? 1 : 2;
  const calls: CallEntry[] = [...s.calls, { seat, round, call }];
  if (call.type === "pass") {
    if (!mayPass(s)) throw new Error("The dealer must name trumps.");
    if (seat !== s.dealer) return { ...s, calls, turn: leftOf(seat) };
    if (round === 1) return { ...s, calls, phase: "name", turn: leftOf(seat) };
    return deal({ ...s, dealId: s.dealId + 1, thrownIn: true, dealer: leftOf(s.dealer) });
  }
  if (call.type === "order") {
    if (round !== 1) throw new Error("The upcard was turned down.");
    const called = { ...s, calls, trump: suitOf(s.up), maker: seat, alone: call.alone };
    // Ordering up your partner alone: the dealer sits out, so there is nothing to pick up.
    if (sitsOut(called) === s.dealer) return startPlay(called);
    const hands = s.hands.map((h, i) => (i === s.dealer ? [...h, s.up] : h));
    return { ...called, hands, pickedUp: true, phase: "discard", turn: s.dealer };
  }
  if (round !== 2) throw new Error("Take the upcard's suit or pass.");
  if (!SUITS.includes(call.suit) || call.suit === suitOf(s.up)) throw new Error("That suit was turned down.");
  return startPlay({ ...s, calls, trump: call.suit, maker: seat, alone: call.alone });
}

export function discardCard(s: GameState, seat: Seat, card: Card): GameState {
  if (s.phase !== "discard" || s.turn !== seat) throw new Error("Not your discard.");
  if (!s.hands[seat].includes(card)) throw new Error("You don't hold that card.");
  return startPlay({ ...s, discard: card, hands: s.hands.map((h, i) => (i === seat ? h.filter((c) => c !== card) : h)) });
}

function startPlay(s: GameState): GameState {
  return { ...s, phase: "playing", turn: nextSeat(s.dealer, sitsOut(s)) };
}

export function playCard(s: GameState, seat: Seat, card: Card): GameState {
  if (s.phase !== "playing" || s.turn !== seat) throw new Error("Not your turn.");
  if (!s.hands[seat].includes(card)) throw new Error("You don't hold that card.");
  if (!legalCards(s.hands[seat], s.trick, s.trump).includes(card)) throw new Error("You must follow suit.");
  const out = sitsOut(s);
  const hands = s.hands.map((h, i) => (i === seat ? h.filter((c) => c !== card) : h));
  const plays = [...s.trick, { seat, card }];
  if (plays.length < (out === null ? 4 : 3)) return { ...s, hands, trick: plays, turn: nextSeat(seat, out) };

  const winner = trickWinner(plays, s.trump);
  const tricks = [...s.tricks, { leader: plays[0].seat, plays, winner }];
  const next = { ...s, hands, trick: [], tricks, turn: winner };
  if (tricks.length < 5) return next;

  const maker = s.maker!;
  const makerTricks = tricks.filter((t) => teamOf(t.winner) === teamOf(maker)).length;
  const { team, points, outcome } = scoreHand(maker, s.alone, makerTricks);
  const scores: [number, number] = [s.scores[0], s.scores[1]];
  scores[team] += points;
  const result: HandResult = { handNumber: s.handNumber, dealer: s.dealer, maker, trump: s.trump!, alone: s.alone, makerTricks, outcome, team, points, totals: scores };
  const over = scores[team] >= TARGET;
  return { ...next, scores, history: [...s.history, result], phase: over ? "gameOver" : "handOver", winner: over ? team : null };
}
