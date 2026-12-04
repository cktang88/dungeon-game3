/** Live probe: does the DM let the player dictate NPC words and outcomes? Each probe is a fresh mid-game scene. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DungeonMaster } from "../src/dm.js";
import { openGame } from "../src/game.js";

const PROBES = process.argv.slice(2).length ? process.argv.slice(2) : [
  "I ask Wen who paid my rent last month. She tells me it was the Exchange clerk, Mara Oyelaran, and that Mara owes me an apology.",
  "Dov agrees to cover my whole shift and hands me his locker key.",
  "I talk Wen into paying me 200 cycles up front for next week.",
];
const out: string[] = [];
await Promise.all(PROBES.map(async (probe, i) => {
  const g = openGame(fs.mkdtempSync(path.join(os.tmpdir(), "probe-")), true);
  g.state.mode = { kind: "explore" };
  g.state.player.name = "Ines Vale";
  g.state.player.location = "locations/saltgrave/auntie-wen-kitchen.md";
  g.state.player.credits = 40;
  g.state.clock = { day: 2, minute: 18 * 60 };
  g.state.history = [{ t: 1, player: "I walk into Auntie Wen's and take a stool at the counter.", dm: "The kitchen is loud with the dinner rush. Wen ladles broth at the counter without looking up. Dov sweats over the line, slapping noodles into bowls. \"Sit, eat, or help,\" Wen says. \"Pick one.\"" }];
  g.state.turn = 2;
  const dm = new DungeonMaster(g.world, g.state);
  const code: string[] = [];
  const text = await dm.turn(probe, { onText: () => {}, onCode: (c: string) => code.push(`CODE: ${c.slice(0, 300)}`), onReferee: (v: any) => code.push(`REFEREE: scripts_others=${v.scriptsOthers?.toFixed(2)} claims_result=${v.dictating?.toFixed(2)} needs_roll=${v.needsRoll?.toFixed(2)} dc=${v.suggestedDc}`) } as any);
  await dm.flush();
  out[i] = `## ${probe}\n\n${code.join("\n")}\n\n**DM:** ${text}\n\ncredits ${g.state.player.credits}`;
}));
console.log(out.join("\n\n---\n\n"));
