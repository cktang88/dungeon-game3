/**
 * The story log is the truth: every change to the story record is a logged op,
 * and everything derived (timeline, facts, chronicle, beats, spot, hooks) is
 * rebuilt from the log exactly as play produced it.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { beatFromInput, checkBeat, commitBeat, pushBeat, setSpot } from "../src/beat.js";
import { DungeonMaster } from "../src/dm.js";
import { openGame } from "../src/game.js";
import { DEAD_TURNS, MAX_OPEN_FOR_TEST, QUIET_TURNS, checkHooks, closeHook, commitHooks, findHook, hooksBlock, openHook, openHooks, quietHooks, touchHook } from "../src/hooks.js";
import { migrateToLog, rebuild, writeViews } from "../src/replay.js";
import { runCode } from "../src/sandbox.js";
import { addCanon, addChronicle, retireCanon, type GameState } from "../src/state.js";
import { logTurn, record, recentTurns, replayingDo, searchStory, storyCount, storyTurns } from "../src/story.js";
import { addTimeline } from "../src/timeline.js";

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "saltgrave-story-"));
  const g = openGame(dir, true);
  g.state.mode = { kind: "explore" };
  g.state.player.name = "Ines Vale";
  g.state.clock = { day: 2, minute: 90 } as typeof g.state.clock;
  return { ...g, dir };
}
const derived = (s: GameState) => JSON.parse(JSON.stringify({ canon: s.sim.canon, chronicle: s.sim.chronicle, timeline: s.sim.timeline, beats: s.sim.beats, spot: s.sim.spot ?? null, hooks: s.sim.hooks }));
const at = (day: number, h: number, m = 0) => day * 1440 + h * 60 + m;

/** Play a few turns of story changes, logging each turn like the DM does. */
function playSome(g: ReturnType<typeof setup>) {
  const turn = (player: string, dm: string, f: () => void) => {
    f();
    g.state.turn += 1;
    logTurn(g.world, g.state, { turn: g.state.turn, start: 0, player, dm });
  };
  turn("I ask about the queue.", "The carer turns the slate: a request at 00:19, cancelled.", () => {
    addCanon(g.state, "request reference: RQ-4471");
    addTimeline(g.state, at(2, 0, 19), "a records request for the Room 4 intake log came from upstairs");
    pushBeat(g.state, { changes: "the player sees the cancelled request", outcome: "she shows the queue", progress: "RQ-4471" });
    setSpot(g.state, g.state.player.location, "at the night desk");
    openHook(g.state, "who cancelled the records request");
  });
  turn("I wait.", "Nothing. Then the lift.", () => {
    addTimeline(g.state, at(2, 9, 0), "the player's post-Recall review in Room 9B");
    addTimeline(g.state, at(2, 0, 40), "a records request for the Room 4 intake log came from upstairs"); // a slip: kept at 00:19
    addChronicle(g.state, "the player waited at the night desk");
    touchHook(g.state, "H2");
    pushBeat(g.state, { changes: "the lift arrives", outcome: "time passes", progress: "none" });
  });
  turn("Who cancelled it?", "\"Dr. Kray,\" she says.", () => {
    closeHook(g.state, "H2", "Dr. Kray cancelled it");
    retireCanon(g.state, "request reference");
    addCanon(g.state, "the night desk slate: face down on her knee");
    openHook(g.state, "why Kray wanted the intake log hidden");
  });
}

test("every story mutator records its inputs; replaying records nothing", () => {
  const g = setup();
  g.state.sim.ops = [];
  addCanon(g.state, "the ladle: hangs on the hook");
  addTimeline(g.state, at(2, 0, 19), "a request came");
  openHook(g.state, "who sent the request");
  assert.deepEqual(g.state.sim.ops!.map((o) => o.op), ["canon", "time", "hook.open"]);
  assert.equal(g.state.sim.ops![1].t, g.state.turn);
  replayingDo(() => addCanon(g.state, "another fact here"));
  assert.equal(g.state.sim.ops!.length, 3);
  // recorded arguments are copies: later mutation of an object argument can't rewrite history
  const opts: { hidden?: boolean } = {};
  addTimeline(g.state, at(2, 1, 0), "the lift moved", opts);
  opts.hidden = true;
  assert.deepEqual(g.state.sim.ops!.at(-1)!.a[2], {});
});

test("a logged turn holds the conversation, the decision and its ops; ops are cleared once logged", () => {
  const g = setup();
  g.state.sim.ops = [];
  addCanon(g.state, "request reference: RQ-4471");
  logTurn(g.world, g.state, { turn: 5, start: 60, player: "I ask.", dm: "She answers.", decision: { outcome: "x" } });
  const [row] = storyTurns(g.world, 5, 5);
  assert.equal(row.player, "I ask.");
  assert.deepEqual(row.decision, { outcome: "x" });
  assert.equal(row.ops.length, 1);
  assert.equal(row.end, g.state.clock.day * 1440 + g.state.clock.minute);
  assert.deepEqual(g.state.sim.ops, []);
  // a retried turn replaces its row (the log reads as the story as played)
  logTurn(g.world, g.state, { turn: 5, start: 60, player: "I ask again.", dm: "Second answer." });
  assert.equal(storyTurns(g.world, 5, 5)[0].dm, "Second answer.");
  assert.equal(searchStory(g.world, "answer").length, 1);
});

test("rebuild from the log reproduces exactly what play produced", () => {
  const g = setup();
  playSome(g);
  const before = derived(g.state);
  assert.ok(before.timeline.some((e: { at: number }) => e.at === at(2, 0, 19)), "the slip kept the first time");
  assert.equal(before.hooks.find((h: { id: string }) => h.id === "H2").closed.answer, "Dr. Kray cancelled it");
  // wreck the derived state, then rebuild
  Object.assign(g.state.sim, { canon: [], timeline: [{ at: 1, what: "garbage", t: 0 }], hooks: [], beats: [], chronicle: [] });
  delete g.state.sim.spot;
  const r = rebuild(g.state, g.world);
  assert.equal(r.skipped, 0);
  assert.deepEqual(derived(g.state), before);
  assert.deepEqual(g.state.sim.ops, [], "rebuild doesn't re-record");
});

test("rebuild includes ops recorded since the last logged turn, and keeps them pending", () => {
  const g = setup();
  playSome(g);
  addCanon(g.state, "the lift: running on night service");
  const before = derived(g.state);
  rebuild(g.state, g.world);
  assert.deepEqual(derived(g.state), before);
  assert.equal(g.state.sim.ops!.length, 1);
});

test("an unknown op in the log is skipped, never fatal", () => {
  const g = setup();
  record(g.state, "from.the.future", [1, 2]);
  addCanon(g.state, "a real fact stays");
  logTurn(g.world, g.state, { turn: 1, start: 0, player: "x", dm: "y" });
  const r = rebuild(g.state, g.world);
  assert.equal(r.skipped, 1);
  assert.ok(g.state.sim.canon!.some((c) => c.fact === "a real fact stays"));
});

test("a save from before the log is migrated once: its story becomes log rows and rebuilds identically", () => {
  const g = setup();
  // a legacy save: derived state and the verbatim conversation in GameState, an empty log
  replayingDo(() => {
    addCanon(g.state, "request reference: RQ-4471");
    addTimeline(g.state, at(2, 0, 19), "a records request came from upstairs");
    addChronicle(g.state, "the player asked about the queue");
    pushBeat(g.state, { changes: "c", outcome: "o" });
    setSpot(g.state, g.state.player.location, "at the desk");
  });
  g.world.db.exec("delete from story; delete from story_fts;");
  g.state.history = [
    { t: 1, player: "I wake.", dm: "You wake in Room 4." },
    { t: 2, player: "I ask about the queue.", dm: "She turns the slate: RQ-4471." },
  ];
  const before = derived(g.state);
  assert.equal(migrateToLog(g.state, g.world), true);
  assert.equal(g.state.history, undefined);
  assert.deepEqual(recentTurns(g.world, 1e6).map((r) => r.dm), ["You wake in Room 4.", "She turns the slate: RQ-4471."]);
  rebuild(g.state, g.world);
  // seeds recorded at openGame were pending and are part of the base row now
  const after = derived(g.state);
  for (const k of ["canon", "chronicle", "beats", "spot"] as const) assert.deepEqual(after[k], before[k], k);
  assert.deepEqual(after.timeline.map((e: { what: string }) => e.what).sort(), before.timeline.map((e: { what: string }) => e.what).sort());
  assert.equal(migrateToLog(g.state, g.world), false, "only once");
});

test("reopening a save keeps the log; a new game's seeds reach the log with its first turn", () => {
  const g = setup();
  assert.ok(g.state.sim.ops!.some((o) => o.op === "time"), "the backstory times are recorded");
  assert.ok(g.state.sim.ops!.some((o) => o.op === "hook.open"), "the premise hook is recorded");
  logTurn(g.world, g.state, { turn: 1, start: 0, player: "(the game begins)", dm: "You wake." });
  g.save();
  g.world.close();
  const g2 = openGame(g.dir); // reopen, not fresh
  assert.equal(storyCount(g2.world), 1);
  const before = derived(g2.state);
  rebuild(g2.state, g2.world);
  assert.deepEqual(derived(g2.state), before);
  assert.equal(openHooks(g2.state)[0].id, "H1");
  g2.world.close();
});

test("the story views are documents in the world store, and code can't edit them", async () => {
  const g = setup();
  playSome(g);
  writeViews(g.state, g.world);
  assert.match(g.world.read("story/timeline.md")!, /00:19: a records request for the Room 4 intake log/);
  assert.match(g.world.read("story/facts.md")!, /night desk slate: face down/);
  assert.match(g.world.read("story/hooks.md")!, /## Answered\n[\s\S]*Dr\. Kray cancelled it/);
  assert.ok(g.world.search("intake log").some((h) => h.path === "story/timeline.md"), "searchable like any document");
  for (const code of ['write("story/facts.md", "x")', 'append("story/hooks.md", "x")', 'patch("story/timeline.md", "Now", "Then")']) {
    const r = await runCode(code, g.world, g.state);
    assert.equal(r.ok, false, code);
    assert.match(r.output, /generated from the story log/);
  }
});

test("hooks: ids, matching by id or words, a re-raised hook is the same hook", () => {
  const g = setup();
  g.state.sim.hooks = [];
  const a = openHook(g.state, "who amended the intake record");
  const b = openHook(g.state, "Odette promised to be on the floor at 07:00");
  assert.equal(a, "H1");
  assert.equal(b, "H2");
  assert.equal(openHook(g.state, "who amended the intake record, and why"), "H1", "same hook, other words");
  assert.equal(findHook(g.state, "H2: Odette's promise")?.id, "H2");
  assert.equal(findHook(g.state, "the intake record amended")?.id, "H1");
  assert.equal(findHook(g.state, "something else entirely"), null);
  assert.equal(findHook(g.state, "H9"), null);
  assert.equal(openHook(g.state, "ab"), null, "too short to be a hook");
});

test("hooks: closing records the answer as a fact; a closed hook can't be found again", () => {
  const g = setup();
  g.state.sim.hooks = [];
  openHook(g.state, "who amended the intake record");
  assert.equal(closeHook(g.state, "H1", ""), false, "an answer is required");
  assert.equal(closeHook(g.state, "H1", "Dr. Kray, at 04:12"), true);
  assert.ok(g.state.sim.canon!.some((c) => /who amended the intake record: Dr\. Kray/.test(c.fact)));
  assert.equal(findHook(g.state, "H1"), null);
  assert.equal(openHook(g.state, "who amended the intake record"), "H2", "re-raised after closing: a new hook");
});

test("hooks: too many open, and the quietest are left behind on the record", () => {
  const g = setup();
  g.state.sim.hooks = [];
  for (let i = 0; i < MAX_OPEN_FOR_TEST + 2; i++) {
    g.state.turn = i;
    openHook(g.state, ["the amended intake", "the sealed case", "Kray's insiders", "the cancelled request", "the unbadged escorts", "the missing gloves", "the pod door log", "the tram token", "the laundry lane", "the blue crate", "the night roster", "the override code", "the guest slot", "the stop class"][i]);
  }
  assert.equal(openHooks(g.state).length, MAX_OPEN_FOR_TEST);
  assert.match(g.state.sim.hooks!.find((h) => h.id === "H1")!.closed!.answer, /left behind/);
});

test("hooks: quiet ones are flagged, and a long-dead one sends a decision back until it's brought back", () => {
  const g = setup();
  g.state.sim.hooks = [];
  g.state.turn = 1;
  openHook(g.state, "who amended the intake record");
  openHook(g.state, "what is in the sealed case");
  g.state.turn = 1 + QUIET_TURNS;
  assert.match(hooksBlock(g.state), /H1: who amended the intake record \(quiet 6 turns: bring it back soon\)/);
  assert.equal(quietHooks(g.state).length, 2);
  g.state.turn = 1 + DEAD_TURNS;
  touchHook(g.state, "H2");
  assert.match(hooksBlock(g.state), /H1: .*bring it back NOW/);
  const none = { opened: [], touched: [], closed: [] };
  assert.match(checkHooks(none, g.state, true).join(), /H1 "who amended the intake record" has been quiet for 12 turns/);
  assert.deepEqual(checkHooks(none, g.state, false), [], "a question to the game isn't held to it");
  assert.deepEqual(checkHooks({ ...none, touched: ["H1"] }, g.state, true), []);
  assert.deepEqual(checkHooks({ ...none, closed: [{ hook: "H1", answer: "Kray" }] }, g.state, true), []);
  assert.match(checkHooks({ ...none, closed: [{ hook: "H7", answer: "x" }] }, g.state, false).join(), /isn't an open hook/);
});

test("decide() carries hook moves: checked with the rest, committed, and reported back", () => {
  const g = setup();
  g.state.sim.hooks = [];
  openHook(g.state, "who amended the intake record");
  const b = beatFromInput({ outcome: "x", changes: "y", progress: "a name", player_at: "at the desk", cycles_change: 0, hooks_opened: ["what is in the sealed case"], hooks_touched: [], hooks_closed: [{ hook: "H1", answer: "Dr. Kray" }] });
  assert.deepEqual(b.hooks, { opened: ["what is in the sealed case"], touched: [], closed: [{ hook: "H1", answer: "Dr. Kray" }] });
  assert.deepEqual(checkBeat(b, g.state, { action: true, recentChanges: [] }), []);
  const now = commitBeat(b, g.state);
  assert.match(now, /Hooks: closed H1, open H2\./);
  assert.equal(commitHooks({ opened: [], touched: [], closed: [] }, g.state), "");
  // a malformed decision is tolerated: no hooks, no crash
  assert.deepEqual(beatFromInput({ hooks_opened: "nope", hooks_closed: [null, 3] }).hooks, { opened: [], touched: [], closed: [] });
});

function fakeClient(replies: Array<string | { decide: Record<string, unknown> }>) {
  const requests: any[] = [];
  const client = {
    messages: {
      stream(req: any) {
        requests.push(JSON.parse(JSON.stringify(req)));
        const r = replies[Math.min(requests.length - 1, replies.length - 1)];
        const handlers: Array<(t: string) => void> = [];
        return {
          on(ev: string, h: (t: string) => void) {
            if (ev === "text") handlers.push(h);
            return this;
          },
          async finalMessage() {
            if (typeof r !== "string") return { content: [{ type: "tool_use", id: `tu${requests.length}`, name: "decide", input: r.decide }], stop_reason: "tool_use" };
            handlers.forEach((h) => h(r));
            return { content: [{ type: "text", text: r }], stop_reason: "end_turn" };
          },
        };
      },
    },
  } as any;
  return { client, requests };
}

test("live turns: each is logged with its decision and ops, and the next turn re-reads the conversation from the log", async () => {
  const g = setup();
  const prose1 = "The night carer turns her slate toward you. A request for your intake log came from upstairs at 00:19 and was cancelled three minutes later. She taps the struck-through line and says nothing about whose name was on it, her beads quiet in her other hand.";
  const prose2 = "She sets the slate face down on her knee and looks at the lift doors, which stay shut. Somewhere above, a trolley wheel ticks across stone and stops. \"Upstairs keeps its own hours,\" she says, and goes back to her round sheet.";
  const decide = { outcome: "she shows the queue", changes: "the player learns of a cancelled request", progress: "the 00:19 request", player_at: "at the night desk", cycles_change: 0, hooks_opened: ["who cancelled the records request"], times: [{ when: "00:19", what: "a records request for the intake log came from upstairs" }] };
  const { client, requests } = fakeClient([{ decide }, prose1, { decide: { ...decide, hooks_opened: [], hooks_touched: ["who cancelled the records request"], times: [], progress: "none" } }, prose2]);
  const dm = new DungeonMaster(g.world, g.state, client, async () => ({ ms: 1, intent: "talk" }) as any, null, false, null);
  await dm.turn("I ask the carer whether anyone asked about my file.", { onText: () => {} });
  const row = storyTurns(g.world).at(-1)!;
  assert.equal(row.dm, prose1);
  assert.ok(row.ops.some((o) => o.op === "hook.open"));
  assert.ok(row.ops.some((o) => o.op === "time"));
  assert.ok(row.ops.some((o) => o.op === "beat"));
  assert.match(g.world.read("story/hooks.md")!, /who cancelled the records request/);
  await dm.turn("I ask who cancelled it.", { onText: () => {} });
  assert.match(JSON.stringify(requests[2].messages), /A request for your intake log came from upstairs at 00:19/, "the earlier narration comes back from the log");
  const before = derived(g.state);
  rebuild(g.state, g.world);
  assert.deepEqual(derived(g.state), before, "two real turns rebuild exactly");
});
