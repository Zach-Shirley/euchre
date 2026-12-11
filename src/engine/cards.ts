// Cards keep the 52-card numbering (suit * 13 + rank, rank 0 = 2 … 12 = ace), but Euchre only
// uses the 24 from nine to ace. Suits: clubs, diamonds, hearts, spades.
export type Card = number;
export type Suit = 0 | 1 | 2 | 3;

export const CLUBS: Suit = 0;
export const DIAMONDS: Suit = 1;
export const HEARTS: Suit = 2;
export const SPADES: Suit = 3;
export const SUITS: readonly Suit[] = [0, 1, 2, 3];

export const NINE = 7;
export const TEN = 8;
export const JACK = 9;
export const QUEEN = 10;
export const KING = 11;
export const ACE = 12;

export const RANK_LABELS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"] as const;
export const SUIT_SYMBOLS = ["♣", "♦", "♥", "♠"] as const;
export const SUIT_NAMES = ["clubs", "diamonds", "hearts", "spades"] as const;
export const SUIT_TITLES = ["Clubs", "Diamonds", "Hearts", "Spades"] as const;

/** The suit printed on the card. The left bower counts as another suit: see effectiveSuit. */
export const suitOf = (card: Card): Suit => Math.floor(card / 13) as Suit;
export const rankOf = (card: Card): number => card % 13;
export const makeCard = (suit: Suit, rank: number): Card => suit * 13 + rank;
export const isRed = (suit: Suit) => suit === DIAMONDS || suit === HEARTS;

/** The other suit of the same colour: clubs with spades, diamonds with hearts. */
export const sisterSuit = (suit: Suit): Suit => (3 - suit) as Suit;

/** The jack of trumps: the highest card. */
export const rightBower = (trump: Suit): Card => makeCard(trump, JACK);
/** The other jack of the same colour: second highest, and a trump in every way. */
export const leftBower = (trump: Suit): Card => makeCard(sisterSuit(trump), JACK);

/** The suit a card belongs to for following suit: the left bower is a trump. */
export function effectiveSuit(card: Card, trump: Suit | null): Suit {
  return trump !== null && card === leftBower(trump) ? trump : suitOf(card);
}

/** Order within a suit. Trumps are 10 to 20 (right 20, left 19); other cards are 0 to 5. */
export function power(card: Card, trump: Suit | null): number {
  if (trump !== null) {
    if (card === rightBower(trump)) return 20;
    if (card === leftBower(trump)) return 19;
    if (suitOf(card) === trump) return 10 + rankOf(card) - NINE;
  }
  return rankOf(card) - NINE;
}

export function cardName(card: Card): string {
  const rankNames = ["two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "jack", "queen", "king", "ace"];
  return `${rankNames[rankOf(card)]} of ${SUIT_NAMES[suitOf(card)]}`;
}

export const DECK: readonly Card[] = SUITS.flatMap((s) => [7, 8, 9, 10, 11, 12].map((r) => makeCard(s, r)));
