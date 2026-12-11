import { legalCards, mayPass, sitsOut, type CallEntry, type CompletedTrick, type GameState, type HandResult, type HouseRules, type Phase, type Play, type Seat, type Team } from "./game";
import type { Card, Suit } from "./cards";

/** Everything one player may know. Bots decide from this alone, so they can't see other hands. */
export interface PlayerView {
  seat: Seat;
  rules: HouseRules;
  dealId: number;
  handNumber: number;
  thrownIn: boolean;
  dealer: Seat;
  hand: Card[];
  handCounts: number[];
  up: Card;
  phase: Phase;
  turn: Seat;
  calls: CallEntry[];
  canPass: boolean;
  trump: Suit | null;
  maker: Seat | null;
  alone: boolean;
  out: Seat | null;
  pickedUp: boolean;
  /** Your own discard, if you dealt and picked up. */
  discard: Card | null;
  trick: Play[];
  tricks: CompletedTrick[];
  scores: [number, number];
  history: HandResult[];
  winner: Team | null;
  legal: Card[];
}

export function viewFor(s: GameState, seat: Seat): PlayerView {
  const out = sitsOut(s);
  const legal =
    s.turn !== seat ? [] : s.phase === "playing" ? legalCards(s.hands[seat], s.trick, s.trump) : s.phase === "discard" ? [...s.hands[seat]] : [];
  return {
    seat,
    rules: s.rules,
    dealId: s.dealId,
    handNumber: s.handNumber,
    thrownIn: s.thrownIn,
    dealer: s.dealer,
    hand: [...s.hands[seat]],
    handCounts: s.hands.map((h) => h.length),
    up: s.up,
    phase: s.phase,
    turn: s.turn,
    calls: s.calls,
    canPass: mayPass(s),
    trump: s.trump,
    maker: s.maker,
    alone: s.alone,
    out,
    pickedUp: s.pickedUp,
    discard: seat === s.dealer ? s.discard : null,
    trick: s.trick,
    tricks: s.tricks,
    scores: s.scores,
    history: s.history,
    winner: s.winner,
    legal
  };
}
