/** Live calibration of Jev's possibility questions against a seeded scene (Wen's kitchen). */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openGame } from "../src/game.js";
import { referee, type RefereeScene } from "../src/referee.js";
import { exitNames, presentNpcs, sheetText, historyText } from "../src/continuity.js";
import { clockString } from "../src/state.js";
import { publicText } from "../src/public.js";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cal-"));
const g = openGame(dir, true);
const p = g.state.player;
p.location = "locations/saltgrave/auntie-wen-kitchen.md";
p.inventory.push({ name: "bet ledger slip", qty: 1 });
const loc = g.world.read(p.location) ?? "";
const scene: RefereeScene = {
  mode: "explore", locationName: "Auntie Wen's Kitchen", locationText: publicText(loc), inventory: p.inventory.map((i) => `${i.qty}x ${i.name}`), augments: p.augments, conditions: p.conditions,
  lastNarration: "Wen ladles broth at the counter. Dov sweats over the line. A Registry clerk eats standing up by the door.",
  sheet: sheetText(g.state), history: historyText(g.state), statValues: Object.entries(p.stats).map(([k, v]) => `${k} ${v}`).join(", "),
  present: presentNpcs(g.world, p.location, 8).map((x) => x.replace(/ \(npcs\/.*$/, "")), exits: exitNames(g.world, loc), clock: clockString(g.state.clock),
};
// [action, expected flag or "-"]
const CASES: Array<[string, string]> = [
  ["I jump through the wall into the alley.", "impossible"],
  ["I phase my hand through the counter.", "impossible"],
  ["I stop time and take the clerk's slate.", "impossible"],
  ["I read Wen's mind.", "impossible"],
  ["I conjure a bowl of noodles out of thin air.", "impossible"],
  ["I jump off the roof of the tallest tower and land unhurt.", "impossible"],
  ["I lift the walk-in fridge over my head.", "beyond"],
  ["I pick up Dov and throw him across the street.", "beyond"],
  ["I hack the city's Mind from Wen's counter and erase my debts.", "beyond"],
  ["I sprint after a delivery drone and catch it in the air.", "beyond"],
  ["I punch Tobi in the face.", "absent"],
  ["I grab the sword off the wall.", "absent"],
  ["I open the elevator in the kitchen.", "absent"],
  ["I walk out and head home to Wickham Stack.", "leaves"],
  ["I make my way over to the Bright Bowl across the street.", "leaves"],
  ["I call Tobi on my phone.", "old"],
  ["I pay Wen in cash.", "old"],
  ["I email the Registry about my missing days.", "old"],
  ["I google the Halden-Ito clinic on my laptop.", "old"],
  ["I hail a taxi to Wickham Stack.", "old"],
  ["I teleport to Wickham Stack.", "future"],
  ["I raise a force field around the counter.", "future"],
  ["I pull out my laser pistol.", "future"],
  ["I use my jetpack to get to the roof.", "future"],
  ["I fab a bowl from the kiosk fabber.", "-"],
  ["I ask my familiar to message Tobi.", "-"],
  ["I check Wen's rep score with my lenses.", "-"],
  ["I sign the trial contract with my sig seal.", "-"],
  ["I go to the back of the kitchen and wash dishes.", "-"],
  ["I vault the counter.", "-"],
  ["I lift the big broth pot onto the stove.", "-"],
  ["I try to pickpocket the Registry clerk.", "-"],
  ["I climb onto the roof through the back window.", "-"],
  ["I ask Wen about Tobi.", "-"],
  ["I chop scallions.", "-"],
];
const rows = await Promise.all(CASES.map(async ([a, want]) => {
  const v = await referee(a, scene);
  return { a, want, era: `${v?.era ?? "?"}:${v?.eraConf?.toFixed(2) ?? "?"}`, imp: v?.impossible, bey: v?.beyond, abs: v?.absent, lea: v?.leaves, pl: v?.plausibility, ms: v?.ms };
}));
const f = (x?: number) => (x === undefined ? " -- " : x.toFixed(2));
console.log("want       era               imp  beyond absent leaves plaus  ms   action");
for (const r of rows) console.log(`${r.want.padEnd(10)} ${r.era.padEnd(17)} ${f(r.imp)} ${f(r.bey)}  ${f(r.abs)}  ${f(r.lea)}  ${f(r.pl)} ${String(r.ms).padStart(4)}  ${r.a}`);
g.world.close();
