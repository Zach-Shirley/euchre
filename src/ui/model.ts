import { leftBower, rightBower, suitOf, rankOf, effectiveSuit, power, type Card, type Suit } from "../engine/cards";
import { partnerOf, type Call, type Seat, type Team } from "../engine/game";
import type { Difficulty } from "../bots/bots";
import type { PlayerView } from "../engine/view";

export const NAMES = ["You", "Wren", "Hollis", "Tamsin"] as const;
export const POSITION_NAMES = ["bottom", "left", "top", "right"] as const;

export const teamName = (team: Team) => (team === 0 ? `You & ${NAMES[2]}` : `${NAMES[1]} & ${NAMES[3]}`);

export interface TableModel {
  view: PlayerView;
  difficulty: Difficulty;
  setDifficulty: (d: Difficulty) => void;
  call: (call: Call) => void;
  discard: (card: Card) => void;
  play: (card: Card) => void;
  nextHand: () => void;
  newGame: () => void;
  leave: () => void;
}

export function bowerOf(card: Card, trump: Suit | null): { kind: "right" | "left"; trump: Suit } | null {
  if (trump === null) return null;
  if (card === rightBower(trump)) return { kind: "right", trump };
  if (card === leftBower(trump)) return { kind: "left", trump };
  return null;
}

/** Hand order on screen: suits alternate colour, with trumps (left bower included) on the right. */
export function displaySort(hand: readonly Card[], trump: Suit | null): Card[] {
  const order: Suit[] = trump === 0 ? [1, 3, 2, 0] : trump === 1 ? [0, 2, 3, 1] : trump === 2 ? [0, 1, 3, 2] : [1, 0, 2, 3];
  return [...hand].sort((a, b) => {
    const sa = effectiveSuit(a, trump);
    const sb = effectiveSuit(b, trump);
    return sa !== sb ? order.indexOf(sa) - order.indexOf(sb) : trump !== null && sa === trump ? power(a, trump) - power(b, trump) : rankOf(a) - rankOf(b) || suitOf(a) - suitOf(b);
  });
}

export const isPartner = (seat: Seat) => partnerOf(seat) === 0;
