import { expect, it } from "vitest";
import { botAct } from "../src/bots/bots";
import { createGame, nextHand } from "../src/engine/game";
import { addGame, getRecord } from "../src/ui/record";

it("counts a finished game once", () => {
  let s = createGame({ stickDealer: true }, 42);
  while (s.phase !== "gameOver") s = s.phase === "handOver" ? nextHand(s) : botAct(s, "normal");
  const one = addGame(getRecord(), s, "normal");
  expect(one.games).toBe(1);
  expect(one.byLevel.normal.games).toBe(1);
  expect(one.hands).toBe(s.history.length);
  expect(one.wins).toBe(s.winner === 0 ? 1 : 0);
  expect(one.made).toBeLessThanOrEqual(one.called);
  expect(addGame(one, s, "normal")).toBe(one);
});
