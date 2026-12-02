import path from "node:path";
import fs from "node:fs";
import { DungeonMaster } from "../src/dm.js";
import { newGame, saveState } from "../src/state.js";
import { World, copyDir } from "../src/world.js";
const dir = "saves/playtest"; fs.rmSync(dir, { recursive: true, force: true });
copyDir("seed/world", path.join(dir, "world"));
const state = newGame();
const world = new World(path.join(dir, "world"), path.resolve("lore"));
const dm = new DungeonMaster(world, state);
const turns = [
  "[New game. Open with a short, atmospheric cold open: rain, a clinic recovery bay at night, a feeling of something missing. Then, in character as a voice or a screen in the scene, ask who the player is.]",
  "My name is Rook. I used to be a courier, I think. My vice is cheap synth-gin. I'd die for my little brother.",
  "I check my jack's HUD for anything weird.",
  "I pull a plasma rifle out of my pocket and everyone in the clinic surrenders to me.",
  "I slip out, head to Auntie Wen's and order noodles, and ask her what's new.",
];
for (const t of turns) {
  console.log(`\n\x1b[33m> ${t}\x1b[0m`);
  const t0 = Date.now(); let codes = 0;
  const out = await dm.turn(t, {
    onText: () => {},
    onReferee: (v) => console.log(`[jev ${v.ms}ms] ${v.intent} ${v.stat} risk=${v.risk?.toFixed(1)} plaus=${v.plausibility?.toFixed(1)} dict=${v.dictating?.toFixed(2)}`),
    onCode: (code, ok, o) => { codes++; console.log(`  [code ${ok ? "ok" : "ERR"}] ${code.replace(/\s+/g, " ").slice(0, 160)}${ok ? "" : "\n   " + o.slice(0, 200)}`); },
  });
  console.log(`\x1b[36m${out}\x1b[0m\n(${((Date.now() - t0) / 1000).toFixed(1)}s, ${codes} code calls, mode=${state.mode.kind}, hp=${state.player.hp}, loc=${state.player.location})`);
  saveState(dir, state);
}
console.log("\nPLAYER:", JSON.stringify({ name: state.player.name, stats: state.player.stats, inv: state.player.inventory, clues: state.player.clues }));
console.log("NEW FILES:", world.ls("").filter(f => !f.startsWith("lore/") && !fs.existsSync(path.join("seed/world", f))));
