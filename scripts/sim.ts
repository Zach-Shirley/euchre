// Bot-versus-bot games: npm run sim -- hard normal 300
import { botAct, type Difficulty } from "../src/bots/bots";
import { createGame, nextHand } from "../src/engine/game";
const [a = "hard", b = "normal", n = "200"] = process.argv.slice(2);
let wins = 0, hands = 0, euchres = 0, alone = 0, aloneMade = 0, throwIns = 0, slow = 0;
for (let g = 0; g < +n; g++) {
  let s = createGame({ stickDealer: g % 2 === 0 }, (g * 7919 + 13) >>> 0);
  while (s.phase !== "gameOver") {
    if (s.phase === "handOver") { s = nextHand(s); continue; }
    const t = performance.now(), before = s.dealId, h = s.handNumber;
    s = botAct(s, (s.turn % 2 === 0 ? a : b) as Difficulty);
    if (s.dealId !== before && s.handNumber === h) throwIns++;
    slow = Math.max(slow, performance.now() - t);
  }
  if (s.winner === 0) wins++;
  hands += s.history.length;
  for (const r of s.history) { if (r.outcome === "euchre") euchres++; if (r.alone) { alone++; if (r.outcome === "alone-march") aloneMade++; } }
}
console.log(`${a} beat ${b} in ${wins}/${n} (${Math.round((100 * wins) / +n)}%); ${(hands / +n).toFixed(1)} hands a game, euchred ${Math.round((100 * euchres) / hands)}%, alone ${Math.round((100 * alone) / hands)}% (swept ${aloneMade}/${alone}), thrown in ${throwIns}, slowest move ${slow.toFixed(0)}ms`);
