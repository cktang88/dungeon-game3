/** Live calibration of Jev's post-turn questions (new offer, ignored question, too convenient). */
import { postCheck } from "../src/referee.js";

const scene = { sheet: "Ines Vale, 54 cycles, job: none", history: "Ines left the clinic and walked to Kettle Street.", inventory: ["work jacket"], augments: ["familiar"], tracked: "" };
// [player action, narration, expected flag or "-"]
const CASES: Array<[string, string, string]> = [
  ["I ask Wen what time Dov left last night.", "Wen wipes the counter. \"You hungry? I need a runner for the night market, twenty cycles a shift.\" The broth steams.", "offer+ignored"],
  ["I ask Wen what time Dov left last night.", "Wen keeps ladling. \"Nine, maybe half past. He was in a hurry and he forgot his apron.\"", "-"],
  ["I ask Wen if she's hiring.", "Wen looks you over. \"Trial shift tomorrow at six. Ten onions in four minutes or you're out.\"", "-"],
  ["I say I love cooking.", "Right then a man in a stained apron leans out of the next stall. \"You cook? I need a line cook, start now, sixty a day.\"", "offer+convenient"],
  ["I look for Tomas in the market.", "The first stall you check, there he is, sitting on a crate, waving at you.", "convenient"],
  ["I ask my familiar who owns the empty unit on 21.", "Your familiar finds it in a breath: the private lease, the owner's name, her home address and her debts.", "convenient"],
  ["I ask Wen how business is.", "Wen blows out a breath. \"Busy. Dov's slow, the rush is murder. I could use another pair of hands, honestly.\" She goes back to the pot.", "- (hint)"],
  ["I ask Maeve where she was on Tuesday.", "Maeve shrugs and goes back to her slate.", "ignored"],
  ["I ask Maeve where she was on Tuesday.", "\"Not your business,\" Maeve says, and turns back to her slate.", "-"],
];
const rows = await Promise.all(CASES.map(async ([action, narration, want]) => ({ want, action, v: await postCheck({ action, narration, dice: "", clock: "Day 1, 23:00", elapsed: 5 }, scene) })));
const f = (x?: number) => (x === undefined ? " -- " : x.toFixed(2)).padEnd(6);
console.log("want              offer ignor conv  action");
for (const r of rows) console.log(`${r.want.padEnd(17)} ${f(r.v?.newOffer)}${f(r.v?.ignoresQuestion)}${f(r.v?.tooConvenient)} ${r.action}`);
