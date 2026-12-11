import { describe, expect, it } from "vitest";
import { CLUBS, DECK, DIAMONDS, HEARTS, SPADES, ACE, JACK, KING, NINE, TEN, QUEEN, effectiveSuit, leftBower, makeCard as mk, power, rightBower, sisterSuit, suitOf } from "../src/engine/cards";
import { beats, createGame, discardCard, legalCards, makeCall, nextHand, partnerOf, playCard, scoreHand, sitsOut, trickWinner, type GameState, type Seat } from "../src/engine/game";
import { viewFor } from "../src/engine/view";
import { botAct, chooseCall, sampleHands } from "../src/bots/bots";

const pass = { type: "pass" } as const;
const newGame = (stickDealer = false, seed = 5) => createGame({ stickDealer }, seed);
const passes = (s: GameState, n: number) => {
  for (let i = 0; i < n; i++) s = makeCall(s, s.turn, pass);
  return s;
};

describe("the deck and the bowers", () => {
  it("is 24 cards, nine to ace", () => {
    expect(DECK.length).toBe(24);
    expect(new Set(DECK).size).toBe(24);
    expect(DECK.every((c) => c % 13 >= NINE)).toBe(true);
  });
  it("pairs suits by colour", () => {
    expect([CLUBS, DIAMONDS, HEARTS, SPADES].map(sisterSuit)).toEqual([SPADES, HEARTS, DIAMONDS, CLUBS]);
  });
  it("ranks trumps right, left, A K Q 10 9", () => {
    const order = [mk(HEARTS, JACK), mk(DIAMONDS, JACK), mk(HEARTS, ACE), mk(HEARTS, KING), mk(HEARTS, QUEEN), mk(HEARTS, TEN), mk(HEARTS, NINE)];
    expect(order[0]).toBe(rightBower(HEARTS));
    expect(order[1]).toBe(leftBower(HEARTS));
    for (let i = 1; i < order.length; i++) {
      expect(power(order[i - 1], HEARTS)).toBeGreaterThan(power(order[i], HEARTS));
      expect(beats(order[i - 1], order[i], HEARTS)).toBe(true);
      expect(beats(order[i], order[i - 1], HEARTS)).toBe(false);
    }
  });
  it("treats the left bower as a trump, and other jacks as ordinary cards", () => {
    expect(effectiveSuit(mk(DIAMONDS, JACK), HEARTS)).toBe(HEARTS);
    expect(effectiveSuit(mk(DIAMONDS, JACK), CLUBS)).toBe(DIAMONDS);
    expect(beats(mk(CLUBS, QUEEN), mk(CLUBS, JACK), HEARTS)).toBe(true);
  });
});

describe("following suit", () => {
  const t = (card: number, seat: Seat = 1) => [{ seat, card }];
  it("makes the left bower follow a trump lead", () => {
    const hand = [mk(DIAMONDS, JACK), mk(CLUBS, ACE)];
    expect(legalCards(hand, t(mk(HEARTS, NINE)), HEARTS)).toEqual([mk(DIAMONDS, JACK)]);
  });
  it("doesn't let the left bower follow its printed suit", () => {
    const hand = [mk(DIAMONDS, JACK), mk(DIAMONDS, NINE)];
    expect(legalCards(hand, t(mk(DIAMONDS, ACE)), HEARTS)).toEqual([mk(DIAMONDS, NINE)]);
    const noDiamonds = [mk(DIAMONDS, JACK), mk(CLUBS, NINE)];
    expect(legalCards(noDiamonds, t(mk(DIAMONDS, ACE)), HEARTS)).toEqual(noDiamonds);
  });
  it("a left bower lead asks for trumps", () => {
    const hand = [mk(DIAMONDS, ACE), mk(HEARTS, NINE)];
    expect(legalCards(hand, t(mk(DIAMONDS, JACK)), HEARTS)).toEqual([mk(HEARTS, NINE)]);
  });
  it("finds the winner: trump, then the suit led; off-suit cards never win", () => {
    const plays = [mk(CLUBS, KING), mk(SPADES, ACE), mk(CLUBS, ACE), mk(HEARTS, NINE)].map((card, i) => ({ seat: i as Seat, card }));
    expect(trickWinner(plays, HEARTS)).toBe(3);
    expect(trickWinner(plays.slice(0, 3), HEARTS)).toBe(2);
    expect(trickWinner(plays.slice(0, 2), HEARTS)).toBe(0);
  });
});

describe("calling trumps", () => {
  it("starts left of the dealer with five cards each and an upcard", () => {
    const s = newGame();
    expect(s.turn).toBe((s.dealer + 1) % 4);
    expect(s.hands.map((h) => h.length)).toEqual([5, 5, 5, 5]);
    expect(new Set([...s.hands.flat(), s.up, ...s.kitty]).size).toBe(24);
  });
  it("ordering up gives the dealer the upcard, then a discard", () => {
    let s = newGame();
    const caller = s.turn;
    s = makeCall(s, caller, { type: "order", alone: false });
    expect(s.phase).toBe("discard");
    expect(s.turn).toBe(s.dealer);
    expect(s.hands[s.dealer]).toContain(s.up);
    expect(s.maker).toBe(caller);
    const drop = s.hands[s.dealer][0];
    s = discardCard(s, s.dealer, drop);
    expect(s.hands[s.dealer].length).toBe(5);
    expect(s.phase).toBe("playing");
    expect(s.turn).toBe((s.dealer + 1) % 4);
  });
  it("won't name the turned-down suit, or name in round one", () => {
    let s = newGame();
    expect(() => makeCall(s, s.turn, { type: "name", suit: 0, alone: false })).toThrow();
    s = passes(s, 4);
    expect(s.phase).toBe("name");
    const down = Math.floor(s.up / 13) as 0 | 1 | 2 | 3;
    expect(() => makeCall(s, s.turn, { type: "name", suit: down, alone: false })).toThrow();
    expect(() => makeCall(s, s.turn, { type: "order", alone: false })).toThrow();
    s = makeCall(s, s.turn, { type: "name", suit: sisterSuit(down), alone: false });
    expect(s.phase).toBe("playing");
    expect(s.pickedUp).toBe(false);
  });
  it("throws the hand in after eight passes and the deal moves on", () => {
    const a = newGame();
    const b = passes(a, 8);
    expect(b.phase).toBe("order");
    expect(b.thrownIn).toBe(true);
    expect(b.dealer).toBe((a.dealer + 1) % 4);
    expect(b.handNumber).toBe(0);
    expect(b.dealId).toBe(1);
  });
  it("stick the dealer: the dealer must name a suit", () => {
    const s = passes(newGame(true), 7);
    expect(s.turn).toBe(s.dealer);
    expect(viewFor(s, s.dealer).canPass).toBe(false);
    expect(() => makeCall(s, s.turn, pass)).toThrow();
  });
});

describe("going alone", () => {
  it("the partner sits out and tricks have three cards", () => {
    let s = newGame();
    const caller = s.turn;
    s = makeCall(s, caller, { type: "order", alone: true });
    s = discardCard(s, s.dealer, s.hands[s.dealer][0]);
    expect(sitsOut(s)).toBe(partnerOf(caller));
    for (let i = 0; i < 3; i++) {
      expect(s.turn).not.toBe(partnerOf(caller));
      s = playCard(s, s.turn, viewFor(s, s.turn).legal[0]);
    }
    expect(s.tricks.length).toBe(1);
    expect(s.hands[partnerOf(caller)].length).toBe(5);
  });
  it("ordering up your dealing partner alone skips the pickup", () => {
    let s = passes(newGame(), 1);
    expect(partnerOf(s.turn)).toBe(s.dealer);
    s = makeCall(s, s.turn, { type: "order", alone: true });
    expect(s.phase).toBe("playing");
    expect(s.pickedUp).toBe(false);
    expect(s.hands[s.dealer].length).toBe(5);
  });
  it("skips a sitting-out partner for the opening lead", () => {
    let s = passes(newGame(), 2);
    s = makeCall(s, s.turn, { type: "order", alone: true });
    s = discardCard(s, s.dealer, s.hands[s.dealer][0]);
    expect(sitsOut(s)).toBe((s.dealer + 1) % 4);
    expect(s.turn).toBe((s.dealer + 2) % 4);
  });
});

describe("scoring", () => {
  it("pays 1 for three or four, 2 for a march, 4 alone, 2 to the defenders for a euchre", () => {
    expect(scoreHand(0, false, 3)).toEqual({ team: 0, points: 1, outcome: "made" });
    expect(scoreHand(0, false, 4).points).toBe(1);
    expect(scoreHand(1, false, 5)).toEqual({ team: 1, points: 2, outcome: "march" });
    expect(scoreHand(2, true, 5)).toEqual({ team: 0, points: 4, outcome: "alone-march" });
    expect(scoreHand(2, true, 4).points).toBe(1);
    for (const alone of [true, false]) expect(scoreHand(2, alone, 2)).toEqual({ team: 1, points: 2, outcome: "euchre" });
  });
});

describe("whole games", () => {
  for (const level of ["easy", "normal"] as const)
    it(`${level} bots always finish legally with the score adding up`, () => {
      for (let seed = 1; seed <= 25; seed++) {
        let s = newGame(seed % 2 === 0, seed);
        for (let guard = 0; s.phase !== "gameOver"; guard++) {
          expect(guard).toBeLessThan(5000);
          s = s.phase === "handOver" ? nextHand(s) : botAct(s, level);
        }
        const sums = [0, 0];
        for (const h of s.history) sums[h.team] += h.points;
        expect(sums).toEqual(s.scores);
        expect(s.scores[s.winner!]).toBeGreaterThanOrEqual(10);
        expect(s.scores[1 - s.winner!]).toBeLessThan(10);
      }
    });
  it("hard bots finish a game too", () => {
    let s = newGame(true, 3);
    while (s.phase !== "gameOver") s = s.phase === "handOver" ? nextHand(s) : botAct(s, "hard");
    expect(s.winner).not.toBeNull();
  });
});

describe("hidden information", () => {
  it("a view holds no other hand, the kitty or the dealer's discard", () => {
    let s = newGame();
    s = makeCall(s, s.turn, { type: "order", alone: false });
    s = discardCard(s, s.dealer, s.hands[s.dealer][0]);
    const other = ((s.dealer + 1) % 4) as Seat;
    const v = viewFor(s, other) as unknown as Record<string, unknown>;
    expect(v.hands).toBeUndefined();
    expect(v.kitty).toBeUndefined();
    expect(v.discard).toBeNull();
  });
  it("sampled deals keep your hand, the right counts and never reuse a card", () => {
    let s = newGame(false, 11);
    while (s.phase !== "playing") s = botAct(s, "normal");
    for (let i = 0; i < 6; i++) s = botAct(s, "normal");
    const v = viewFor(s, s.turn);
    const played = [...v.tricks.flatMap((t) => t.plays), ...v.trick].map((p) => p.card);
    for (let i = 0; i < 50; i++) {
      const hands = sampleHands(v, Math.random);
      expect([...hands[v.seat]].sort()).toEqual([...v.hand].sort());
      const all = hands.flat();
      expect(new Set([...all, ...played]).size).toBe(all.length + played.length);
      hands.forEach((h, seat) => seat !== v.out && expect(h.length).toBe(v.handCounts[seat]));
    }
  });
});

describe("bots near the end of the game", () => {
  it("never go alone within two points of winning", () => {
    const base = createGame({ stickDealer: true }, 5);
    const up = base.up;
    const suit = suitOf(up);
    // The best possible hand in the turned-up suit: both bowers and the top trumps left.
    const hand = DECK.filter((c) => c !== up)
      .sort((a, b) => power(b, suit) - power(a, suit))
      .slice(0, 5);
    const at = (score: number) => ({ ...viewFor({ ...base, scores: [score, score] }, base.turn), hand });
    for (const level of ["normal", "hard"] as const) {
      expect(chooseCall(at(0), level)).toEqual({ type: "order", alone: true });
      expect(chooseCall(at(8), level)).toEqual({ type: "order", alone: false });
    }
  });
});
