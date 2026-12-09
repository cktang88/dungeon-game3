/**
 * Rebuild a save's derived story state (timeline, facts, chronicle, recent
 * decisions, the player's spot, hooks) from its story log, and rewrite the
 * story/ views. Use after fixing a bug in one of the derivations.
 *
 *   npx tsx scripts/rebuild.ts saves/slot1 [--dry]
 */
import { openGame } from "../src/game.js";
import { rebuild, writeViews } from "../src/replay.js";

const dir = process.argv[2];
if (!dir) {
  console.error("usage: npx tsx scripts/rebuild.ts <saveDir> [--dry]");
  process.exit(1);
}
const dry = process.argv.includes("--dry");
const g = openGame(dir);
const size = (s: typeof g.state) => ({ facts: s.sim.canon?.length ?? 0, timeline: s.sim.timeline?.length ?? 0, chronicle: s.sim.chronicle?.length ?? 0, hooks: s.sim.hooks?.length ?? 0 });
const before = size(g.state);
const r = rebuild(g.state, g.world);
console.log(`replayed ${r.ops} ops from ${r.turns} logged turns (${r.skipped} skipped)`);
console.log("before", before, "\nafter ", size(g.state));
if (!dry) {
  writeViews(g.state, g.world);
  g.save();
  console.log("saved");
}
g.world.close();
