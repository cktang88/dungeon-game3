/**
 * Full DM turns, timed: copies one save N times per input, plays the same turn on
 * each in parallel, and prints median wall time to the end of the narration, time
 * to the first word, decide() rejections and narration length. The model and
 * effort come from the usual env (DM_MODEL, DM_EFFORT), so compare configs by
 * running it once per config on the same save:
 *
 *   DM_MODEL=meta/muse-ember-1.1:free DM_EFFORT=medium npx tsx scripts/turnbench.ts saves/x/run-1 ember-medium 3
 */
import fs from "node:fs";
import path from "node:path";
import { openGame } from "../src/game.js";
import { DungeonMaster } from "../src/dm.js";
const [src, tag, nStr] = process.argv.slice(2);
// the defaults suit a save where the player is at the Lamplight with Mara; TB_INPUTS="a|b|c" for another
const inputs = process.env.TB_INPUTS ? process.env.TB_INPUTS.split("|") : ["ask Mara who else was asking about Sefa tonight, and offer her a drink", "look around the bar for anyone watching me", "leave and walk to the Lineworks substation"];
const N = Number(nStr ?? 2);
const jobs = inputs.flatMap((inp, i) => Array.from({ length: N }, (_, r) => ({ inp, dir: path.join(path.dirname(src), `tb-${tag}-${i}-${r}`) })));
const res = await Promise.all(jobs.map(async ({ inp, dir }) => {
  fs.rmSync(dir, { recursive: true, force: true }); fs.cpSync(src, dir, { recursive: true });
  const g = openGame(dir);
  const dm = new DungeonMaster(g.world, g.state);
  let first = 0, rejects = 0;
  const t0 = performance.now();
  const out = await dm.turn(inp, { onText: () => { if (!first) first = performance.now() - t0; }, onBeat: () => rejects++ });
  return { total: (performance.now() - t0) / 1000, first: first / 1000, rejects, len: String(out ?? "").length };
}));
const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
console.log(`${tag.padEnd(14)} turns ${res.length}  median total ${med(res.map((r) => r.total)).toFixed(1)}s  (min ${Math.min(...res.map((r) => r.total)).toFixed(1)} max ${Math.max(...res.map((r) => r.total)).toFixed(1)})  first word ${med(res.map((r) => r.first)).toFixed(1)}s  rejects ${res.reduce((a, r) => a + r.rejects, 0)}  chars ${med(res.map((r) => r.len))}`);
