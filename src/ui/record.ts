import type { Difficulty } from "../bots/bots";
import { teamOf, type GameState } from "../engine/game";
import { load, save } from "./storage";

/** Career totals, kept on this device. A game counts when it ends. */
export interface Record_ {
  games: number;
  wins: number;
  streak: number;
  bestStreak: number;
  byLevel: Record<Difficulty, { games: number; wins: number }>;
  hands: number;
  /** Hands where your team called trumps, and how many it made. */
  called: number;
  made: number;
  /** Times your team euchred the opponents. */
  euchres: number;
  /** Your own loners, and how many took all five. */
  loners: number;
  lonersSwept: number;
  lastGame: string;
}

const KEY = "euchre.record";
const empty = (): Record_ => ({
  games: 0,
  wins: 0,
  streak: 0,
  bestStreak: 0,
  byLevel: { easy: { games: 0, wins: 0 }, normal: { games: 0, wins: 0 }, hard: { games: 0, wins: 0 } },
  hands: 0,
  called: 0,
  made: 0,
  euchres: 0,
  loners: 0,
  lonersSwept: 0,
  lastGame: ""
});

export function getRecord(): Record_ {
  const base = empty();
  const r = load<Partial<Record_>>(KEY, {});
  return { ...base, ...r, byLevel: { ...base.byLevel, ...r.byLevel } };
}

export function addGame(r: Record_, s: GameState, level: Difficulty): Record_ {
  const id = `${s.seed}:${s.history.length}:${s.scores.join(",")}`;
  if (r.lastGame === id) return r;
  const won = s.winner === 0;
  const ours = s.history.filter((h) => teamOf(h.maker) === 0);
  const theirs = s.history.filter((h) => teamOf(h.maker) === 1);
  const loners = s.history.filter((h) => h.maker === 0 && h.alone);
  const streak = won ? r.streak + 1 : 0;
  const lv = r.byLevel[level];
  return {
    games: r.games + 1,
    wins: r.wins + (won ? 1 : 0),
    streak,
    bestStreak: Math.max(r.bestStreak, streak),
    byLevel: { ...r.byLevel, [level]: { games: lv.games + 1, wins: lv.wins + (won ? 1 : 0) } },
    hands: r.hands + s.history.length,
    called: r.called + ours.length,
    made: r.made + ours.filter((h) => h.outcome !== "euchre").length,
    euchres: r.euchres + theirs.filter((h) => h.outcome === "euchre").length,
    loners: r.loners + loners.length,
    lonersSwept: r.lonersSwept + loners.filter((h) => h.outcome === "alone-march").length,
    lastGame: id
  };
}

export function recordGame(s: GameState, level: Difficulty) {
  save(KEY, addGame(getRecord(), s, level));
}
