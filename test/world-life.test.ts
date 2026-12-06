/**
 * The world's own life and its clock: NPC schedules that run off-screen, and the
 * timeline that keeps every stated time in order.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type Anthropic from "@anthropic-ai/sdk";
import { audit } from "../src/auditor.js";
import { openGame } from "../src/game.js";
import { castBlock, syncPeople } from "../src/people.js";
import { parseSchedule, setLocation, tickSchedules } from "../src/schedule.js";
import { addTimeline, parseWhen, parseWhenX, timelineBlock, whenLong } from "../src/timeline.js";

const CLINIC = "locations/saltgrave/ninefold-clinic.md";
const KITCHEN = "locations/saltgrave/auntie-wen-kitchen.md";
function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "saltgrave-life-"));
  const g = openGame(dir, true);
  g.state.mode = { kind: "explore" };
  g.state.player.name = "Ines Vale";
  g.state.player.location = CLINIC;
  syncPeople(g.state, g.world);
  return g;
}
const at = (day: number, h: number, m = 0) => day * 1440 + h * 60 + m;
const reply = (o: unknown) => ({ messages: { create: async () => ({ content: [{ type: "text", text: JSON.stringify(o) }] }) } }) as unknown as Pick<Anthropic, "messages">;

test("times read against the clock: absolute, today, ago, yesterday, negative days", () => {
  const now = at(2, 1, 0); // Day 2 01:00
  assert.equal(parseWhen("Day 2 00:19", now), at(2, 0, 19));
  assert.equal(parseWhen("00:19", now), at(2, 0, 19));
  assert.equal(parseWhen("Day -2 03:10", now), at(-2, 3, 10));
  assert.equal(parseWhen("three nights ago", now), at(-1, 23, 0));
  assert.equal(parseWhen("eleven days ago", now), at(-9, 12, 0));
  assert.equal(parseWhen("40 minutes ago", now), now - 40);
  assert.equal(parseWhen("yesterday 14:00", now), at(1, 14, 0));
  assert.equal(parseWhen("tonight", now), null);
  assert.equal(whenLong(at(-2, 3, 10)), "Day -2 (Friday), 03:10");
});

test("a new game fixes the player's backstory times; the timeline is shown in order with NOW", () => {
  const g = setup();
  const tl = g.state.sim.timeline!;
  assert.ok(tl.some((e) => /arrives at the Ninefold clinic unconscious/.test(e.what) && e.at === at(-2, 3, 10) && e.hidden));
  addTimeline(g.state, at(2, 0, 19), "a records request for the Room 4 intake log came from upstairs");
  g.state.clock = { day: 2, minute: 60 } as typeof g.state.clock;
  const block = timelineBlock(g.state, "the records request");
  const order = ["Day -2 (Friday), 03:10", "Day 1 (Monday), 23:45", "Day 2 (Tuesday), 00:19", "NOW: Day 2 (Tuesday), 01:00"].map((x) => block.indexOf(x));
  assert.ok(order.every((x, i) => x >= 0 && (i === 0 || x > order[i - 1])), block);
  assert.match(block, /\(the player doesn't know this\)/);
});

test("re-timing an established event is a slip; the same event at the same time is not", () => {
  const g = setup();
  assert.equal(addTimeline(g.state, at(2, 0, 19), "a records request for the Room 4 intake log came through from upstairs"), null);
  assert.equal(addTimeline(g.state, at(2, 0, 25), "records request for the Room 4 intake log came from upstairs"), null);
  const slip = addTimeline(g.state, at(2, 0, 40), "the records request for the Room 4 intake log came down from upstairs");
  assert.match(slip!, /TIMELINE SLIP[\s\S]*00:40[\s\S]*already fixed it at Day 2 \(Tuesday\), 00:19/);
});

test("the ledger books timed events from the narration and corrects a slip next turn", async () => {
  const g = setup();
  g.state.clock = { day: 2, minute: 60 } as typeof g.state.clock;
  await audit(reply({ timeline: [{ when: "Day 2 00:19", what: "a records request for the Room 4 intake log came from upstairs" }] }), g.world, g.state, { player: "anyone asking about my file?", narration: 'She checks the queue. "A records request for the Room 4 intake log came from upstairs at 00:19."', codeLog: "" });
  assert.ok(g.state.sim.timeline!.some((e) => e.at === at(2, 0, 19)));
  g.state.sim.correction = null;
  await audit(reply({ timeline: [{ when: "00:40", what: "the records request for the Room 4 intake log came from upstairs" }] }), g.world, g.state, { player: "when was that?", narration: '"The request came at 00:40," she says.', codeLog: "" });
  assert.match(g.state.sim.correction ?? "", /TIMELINE SLIP/);
  // a time the narration never said isn't booked
  const before = g.state.sim.timeline!.length;
  await audit(reply({ timeline: [{ when: "05:55", what: "a delivery" }] }), g.world, g.state, { player: "x", narration: "Nothing much happens.", codeLog: "" });
  assert.equal(g.state.sim.timeline!.length, before);
});

test("a planned schedule keeps only future, real-place, in-order steps", () => {
  const g = setup();
  g.state.clock = { day: 2, minute: 60 } as typeof g.state.clock;
  const s = parseSchedule({ goal: "keep her job", steps: [
    { when: "Day 2 06:00", what: "Odette ends her shift and goes home.", where: "locations/nowhere.md" },
    { when: "Day 2 01:30", what: "Odette checks the night queue again.", where: CLINIC },
    { when: "Day 9 10:00", what: "far future", where: null },
    { what: "no time" },
  ] }, g.state, g.world, 0)!;
  assert.deepEqual(s.steps.map((x) => x.what), ["Odette checks the night queue again.", "Odette ends her shift and goes home."]);
  assert.equal(s.steps[1].where, undefined, "unknown place dropped");
});

test("schedules run off-screen: people move, remember it, and the timeline records it; here, it's shown", () => {
  const g = setup();
  g.state.clock = { day: 2, minute: 60 } as typeof g.state.clock;
  const reg = syncPeople(g.state, g.world);
  const wen = Object.values(reg).find((p) => p.name === "Auntie Wen")!;
  const odette = Object.values(reg).find((p) => p.name === "Odette Pell")!;
  g.state.sim.schedules = {
    [wen.id]: { goal: "the morning order", planned: 0, mem: 0, steps: [{ at: at(2, 0, 30), what: "Auntie Wen walks to the clinic to ask after a regular.", where: CLINIC }] },
    [odette.id]: { goal: "keep her job", planned: 0, mem: 0, steps: [{ at: at(2, 0, 50), what: "Odette Pell leaves for the kitchens on Kettle Street.", where: KITCHEN }] },
  };
  // Odette is mid-conversation with the player: she doesn't vanish, the narrator is told she has somewhere to be
  const notes = tickSchedules(g.state, g.world, new Set([odette.id]));
  assert.ok(notes.some((n) => /HAPPENING HERE[\s\S]*Auntie Wen walks to the clinic/.test(n)), notes.join("\n"));
  assert.ok(notes.some((n) => /night carer|Odette/.test(n) && /somewhere to be/.test(n)), notes.join("\n"));
  assert.equal(syncPeople(g.state, g.world)[wen.id].location, CLINIC, "Wen's document moved");
  assert.match(g.world.read(wen.id)!, /\(did\) Auntie Wen walks to the clinic/);
  assert.equal(syncPeople(g.state, g.world)[odette.id].location, CLINIC, "Odette stays while in the scene");
  // out of the scene, she goes
  const later = tickSchedules(g.state, g.world, new Set());
  assert.equal(syncPeople(g.state, g.world)[odette.id].location, KITCHEN);
  assert.ok(g.state.sim.timeline!.some((e) => /Odette Pell leaves for the kitchens/.test(e.what) && e.hidden));
  assert.equal(later.length, 0);
});

test("CAST shows a present person's own next plan", () => {
  const g = setup();
  const reg = syncPeople(g.state, g.world);
  const odette = Object.values(reg).find((p) => p.name === "Odette Pell")!;
  g.state.sim.schedules = { [odette.id]: { goal: "keep her job", planned: 0, mem: 0, steps: [{ at: at(2, 6, 0), what: "Odette ends her shift at six." }] } };
  assert.match(castBlock(g.state, g.world, CLINIC, "I ask the carer"), /own plans: keep her job; next, Odette ends her shift at six\. \(Day 2 \(Tuesday\), 06:00\)/);
});

test("setLocation works with and without front matter", () => {
  const g = setup();
  g.world.write("npcs/a.md", "---\nname: A\nlocation: x.md\n---\n# A\n");
  setLocation(g.world, "npcs/a.md", KITCHEN);
  assert.match(g.world.read("npcs/a.md")!, new RegExp(`^location: ${KITCHEN}$`, "m"));
  g.world.write("npcs/b.md", "# B\nLocation: locations/x.md (lobby)\n");
  setLocation(g.world, "npcs/b.md", KITCHEN);
  assert.match(g.world.read("npcs/b.md")!, new RegExp(`Location: ${KITCHEN}`));
});

test("a day-only time never gets an invented hour, and agrees with any clock time that day", () => {
  const g = setup();
  g.state.clock = { day: 2, minute: 90 } as typeof g.state.clock;
  const n = 2 * 1440 + 90;
  const pw = parseWhenX("three days ago", n)!;
  assert.equal(pw.approx, true);
  assert.equal(addTimeline(g.state, pw.at, "the clinic filed a Recall charge under the player's account", { approx: true }), null);
  const block = timelineBlock(g.state, "Recall charge");
  assert.match(block, /Day -1 \(Saturday\) \(hour not stated\): the clinic filed a Recall charge/);
  assert.doesNotMatch(block, /Day -1 \(Saturday\), 12:00/);
  // a later telling with a clock time on the same day sharpens it, not a slip
  assert.equal(addTimeline(g.state, -1 * 1440 + 21 * 60, "the clinic filed the Recall charge under the player's account"), null);
  assert.match(timelineBlock(g.state, "Recall charge"), /Day -1 \(Saturday\), 21:00: the clinic filed a Recall charge/);
});

test("upcoming events are marked as not yet happened; just-seen events stay out of the block", () => {
  const g = setup();
  g.state.clock = { day: 2, minute: 90 } as typeof g.state.clock;
  g.state.turn = 20;
  addTimeline(g.state, 2 * 1440 + 9 * 60, "the player's post-Recall review in Room 9B");
  addTimeline(g.state, 2 * 1440 + 80, "a lamp went out under the shed door");
  const block = timelineBlock(g.state, "review");
  assert.match(block, /UPCOMING, in 7\.5 hours: Day 2 \(Tuesday\), 09:00: the player's post-Recall review/);
  assert.doesNotMatch(block, /lamp went out/, "seen this turn: it's in the conversation");
});

test("'this morning' treated as past in the small hours is flagged", async () => {
  const { timeLint } = await import("../src/director.js");
  assert.match(timeLint('"Your review was booked for 09:00 this morning, and you missed it," your familiar says.', 85, 90).join(), /this morning hasn't happened yet/);
  assert.equal(timeLint('"Your review is at 09:00 this morning," your familiar says.', 85, 90).length, 0);
});

test("a real action answered with one bookkeeping line is redone once, fully narrated", async () => {
  const { DungeonMaster } = await import("../src/dm.js");
  const g = setup();
  const replies = ["The fibre is logged in your jacket pocket, and it's 02:47.", "You lift the grey fibre off the latch with a fold of paper and slide it into your pocket. The prints run up the lane, a heavy boot dragging its heel beside a narrower step, and you follow them with the torch held low. At the lane mouth the concrete gives way to cracked tar and the marks thin out, but a smear of grease on the bollard at the corner catches the light, still tacky. Up on Kettle Street a shutter rattles, and somewhere past the noodle carts a door closes softly."];
  const requests: any[] = [];
  const client = { messages: { stream(req: any) {
    requests.push(JSON.parse(JSON.stringify(req)));
    const text = replies[Math.min(requests.length - 1, replies.length - 1)];
    const handlers: Array<(t: string) => void> = [];
    return { on(ev: string, h: (t: string) => void) { if (ev === "text") handlers.push(h); return this; }, async finalMessage() { handlers.forEach((h) => h(text)); return { content: [{ type: "text", text }], stop_reason: "end_turn" }; } };
  } } } as any;
  const verdict = async () => ({ ms: 1, intent: "explore" }) as any;
  const dm = new DungeonMaster(g.world, g.state, client, verdict, null, false, async () => null);
  const out = await dm.turn("I bag the fibre and follow the prints up toward Kettle Street.", { onText: () => {} });
  assert.equal(requests.length, 2);
  assert.match(JSON.stringify(requests[1].messages.at(-1)), /too thin/);
  assert.match(out, /follow them with the torch held low/);
});

test("weekday names resolve to the nearest such day", () => {
  const now = 2 * 1440 + 90; // Day 2 (Tuesday) 01:30
  assert.equal(parseWhen("Friday 02:55", now), -2 * 1440 + 2 * 60 + 55);
  assert.equal(parseWhen("last Monday", now), 1 * 1440 + 12 * 60);
  assert.equal(parseWhen("next Thursday 09:00", now), 4 * 1440 + 9 * 60);
  assert.equal(parseWhenX("Friday 02:55", now)!.approx, false);
});
