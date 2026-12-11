import { useCallback, useEffect, useMemo, useState } from "react";
import { botAct, type Difficulty } from "../bots/bots";
import { createGame, discardCard, makeCall, nextHand, playCard, type GameState, type HouseRules } from "../engine/game";
import { randomSeed } from "../engine/rng";
import { viewFor } from "../engine/view";
import type { TableModel } from "./model";
import { recordGame } from "./record";
import { load, save } from "./storage";

export interface Settings {
  difficulty: Difficulty;
  rules: HouseRules;
  /** Bot pace: 1 = normal, 0.5 = fast. */
  pace: number;
}

interface SavedGame {
  version: 1;
  state: GameState;
  difficulty: Difficulty;
}

const SAVE_KEY = "euchre.game";
export const TRICK_PAUSE_MS = 1450;
const BOT_DELAY_MS = 800;

/** The level is your opponents'. Your partner always plays at Normal, so Hard is harder for you. */
const levelFor = (seat: number, level: Difficulty): Difficulty => (seat === 2 ? "normal" : level);

export function savedGame(): SavedGame | null {
  const saved = load<SavedGame | null>(SAVE_KEY, null);
  if (!saved || saved.version !== 1 || !Array.isArray(saved.state?.hands) || saved.state.phase === "gameOver") return null;
  return saved;
}

export function useLocalGame(settings: Settings, resume: boolean, paused: boolean, onExit: () => void): TableModel {
  const [game, setGame] = useState<{ state: GameState; difficulty: Difficulty }>(() => {
    const saved = resume ? savedGame() : null;
    return saved ?? { state: createGame(settings.rules, randomSeed()), difficulty: settings.difficulty };
  });
  const { state, difficulty } = game;

  useEffect(() => {
    save(SAVE_KEY, { version: 1, state, difficulty } satisfies SavedGame);
  }, [state, difficulty]);

  const update = useCallback((fn: (s: GameState) => GameState) => {
    setGame((g) => {
      try {
        return { ...g, state: fn(g.state) };
      } catch {
        // A stale click (a double tap, say) is ignored: the engine refused it.
        return g;
      }
    });
  }, []);

  // Bots act after a short pause, longer after a trick so it can be seen. A paused game waits.
  useEffect(() => {
    const botsTurn = state.phase !== "handOver" && state.phase !== "gameOver" && state.turn !== 0;
    if (!botsTurn || paused) return;
    const justFinished = state.phase === "playing" && state.trick.length === 0 && state.tricks.length > 0;
    const firstCall = state.phase === "order" && state.calls.length === 0;
    const delay = justFinished ? TRICK_PAUSE_MS + 250 * settings.pace : (BOT_DELAY_MS + (firstCall ? 900 : 0)) * settings.pace;
    const id = setTimeout(() => update((s) => botAct(s, levelFor(s.turn, difficulty))), delay);
    return () => clearTimeout(id);
  }, [state, difficulty, settings.pace, paused, update]);

  useEffect(() => {
    if (state.phase === "gameOver") recordGame(state, difficulty);
  }, [state, difficulty]);

  const view = useMemo(() => viewFor(state, 0), [state]);

  return {
    view,
    difficulty,
    setDifficulty: (d) => setGame((g) => ({ ...g, difficulty: d })),
    call: (call) => update((s) => makeCall(s, 0, call)),
    discard: (card) => update((s) => discardCard(s, 0, card)),
    play: (card) => update((s) => playCard(s, 0, card)),
    nextHand: () => update(nextHand),
    newGame: () => setGame((g) => ({ state: createGame(g.state.rules, randomSeed()), difficulty: g.difficulty })),
    leave: onExit
  };
}
