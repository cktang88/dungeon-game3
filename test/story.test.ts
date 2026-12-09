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
    logTurn(g.world, g.state, { turn: g.state.turn - 1, start: 0, player, dm }); // as the DM logs: the turn the changes ran on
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
  logTurn(g.world, g.state, { turn: 0, start: 0, player: "x", dm: "y" });
  g.state.turn = 1;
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
  logTurn(g.world, g.state, { turn: 0, start: 0, player: "(the game begins)", dm: "You wake." });
  g.state.turn = 1;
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

// ---- review findings ----

test("a long decision (well past 2000 characters) completes the turn and is logged whole", async () => {
  const g = setup();
  const prose = "The night carer reads every line of the queue to you, slowly, one finger on the slate, and the list goes on longer than either of you expected, request after request, all of them cancelled before morning by the same unnamed sender upstairs.";
  const news = Array.from({ length: 30 }, (_, i) => ({ thing: `queue line ${i + 1}`, detail: `a cancelled request for a records pull, number ${1000 + i}, struck through in grey` }));
  const decide = { outcome: "she reads out the whole queue", changes: "the player sees thirty cancelled requests", progress: "the queue", player_at: "at the night desk", cycles_change: 0, new: news };
  assert.ok(JSON.stringify(decide).length > 2000);
  const { client } = fakeClient([{ decide }, prose]);
  const dm = new DungeonMaster(g.world, g.state, client, async () => ({ ms: 1, intent: "talk" }) as any, null, false, null);
  const out = await dm.turn("I ask her to read me the whole queue.", { onText: () => {} });
  assert.equal(out, prose);
  assert.equal((storyTurns(g.world).at(-1)!.decision as { new: unknown[] }).new.length, 30);
});

test("the DM's code can read the story record through sim but never change it unrecorded", async () => {
  const g = setup();
  addCanon(g.state, "the ladle: hangs on the hook");
  const before = derived(g.state);
  const read = await runCode("return sim.canon.length + ' ' + sim.timeline.length", g.world, g.state);
  assert.equal(read.ok, true);
  for (const code of ["sim.canon.push({ t: 0, fact: 'forged' })", "sim.canon = []", "sim.hooks[0].closed = { t: 0, answer: 'x' }", "delete sim.timeline", "sim.ops = []", "sim.spot = { loc: 'x', at: 'y', t: 0 }"]) {
    const r = await runCode(code, g.world, g.state);
    assert.equal(r.ok, false, code);
  }
  assert.deepEqual(derived(g.state), before, "nothing changed");
  const other = await runCode("sim.mysteryPull = 2; return sim.mysteryPull", g.world, g.state);
  assert.equal(other.ok, true, "the rest of sim stays writable");
});

test("an overdue hook sends a decision back once a turn, without using up the retries for real errors", async () => {
  const g = setup();
  g.state.sim.hooks = [];
  g.state.turn = 1;
  openHook(g.state, "who amended the intake record");
  g.state.turn = 1 + DEAD_TURNS;
  addTimeline(g.state, at(2, 0, 19), "a records request for the Room 4 intake log came from upstairs");
  const prose = "She turns the slate toward you without a word. The struck-through line is still there, a request sent from upstairs and withdrawn before anyone could act on it, and below it the blank space where the sender's name should be.";
  const bad = { outcome: "x", changes: "the player sees the request", progress: "the request", player_at: "at the desk", cycles_change: 0, times: [{ when: "00:40", what: "a records request for the Room 4 intake log came from upstairs" }] };
  const good = { ...bad, times: [{ when: "00:19", what: "a records request for the Room 4 intake log came from upstairs" }] };
  // real error + overdue hook, real error again (the hook isn't repeated), then right and accepted
  const { client, requests } = fakeClient([{ decide: bad }, { decide: bad }, { decide: good }, prose]);
  const rejected: string[][] = [];
  const dm = new DungeonMaster(g.world, g.state, client, async () => ({ ms: 1, intent: "act" }) as any, null, false, null);
  await dm.turn("I look at the queue.", { onText: () => {}, onBeat: (e) => rejected.push(e) });
  assert.equal(rejected.length, 2, "two for the time; the hook rode along with the first");
  assert.ok(rejected[0].some((e) => /00:19/.test(e)) && rejected[0].some((e) => /^hooks:/.test(e)));
  assert.ok(rejected[1].some((e) => /00:19/.test(e)) && !rejected[1].some((e) => /^hooks:/.test(e)), "the hook isn't raised twice");
  assert.equal(requests.at(-1).tool_choice.type, "auto", "then accepted");
});

test("a slid position is sent back once a turn, then the model's answer stands", async () => {
  const g = setup();
  setSpot(g.state, g.state.player.location, "inside a clinic-booked pod, leaving Kettle Street for Wickham Stack");
  const prose = "Your familiar answers in your ear. The address on the booking is your own pod, twenty-one floors up in a Dividend tower, and the key-phrase in your jacket matches it. It cannot see who asked the clinic to send you there.";
  const slid = { outcome: "x", changes: "the player learns the address", progress: "the address", player_at: "Recovery Room 4, standing by the door", cycles_change: 0 };
  const { client, requests } = fakeClient([{ decide: slid }, { decide: slid }, prose]);
  const rejected: string[][] = [];
  const dm = new DungeonMaster(g.world, g.state, client, async () => ({ ms: 1, intent: "act" }) as any, null, false, null);
  await dm.turn("ask familiar about the wickham address", { onText: () => {}, onBeat: (e) => rejected.push(e) });
  assert.equal(rejected.length, 1);
  assert.match(rejected[0][0], /^player_at:/);
  assert.equal(requests.at(-1).tool_choice.type, "auto", "the second ask is accepted");
});

test("re-raising an overdue hook in other words brings it back", () => {
  const g = setup();
  g.state.sim.hooks = [];
  g.state.turn = 1;
  openHook(g.state, "who amended the intake record");
  g.state.turn = 1 + DEAD_TURNS;
  assert.deepEqual(checkHooks({ opened: ["who amended the intake record, and when"], touched: [], closed: [] }, g.state, true), []);
});

test("a short or loose reference doesn't match the wrong hook", () => {
  const g = setup();
  g.state.sim.hooks = [];
  openHook(g.state, "who holds the courier's debt to Marrow");
  assert.equal(findHook(g.state, "the debt"), null, "one shared word isn't the same hook");
  assert.equal(openHook(g.state, "the debt collector at the gate"), "H2", "a new question isn't folded into an old one");
  assert.equal(touchHook(g.state, "debt"), false);
  assert.equal(findHook(g.state, "the courier's debt to Marrow")?.id, "H1");
});

test("pruning a long hook list drops only old closed hooks, never an open one", () => {
  const g = setup();
  g.state.sim.hooks = [];
  g.state.turn = 0;
  openHook(g.state, "what happened in the removed hours");
  const topics = Array.from({ length: 70 }, (_, i) => `ledger entry number ${i} for warehouse ${String.fromCharCode(97 + (i % 26))}${i}`);
  for (const [i, q] of topics.entries()) {
    g.state.turn = 100 + i;
    const id = openHook(g.state, q)!;
    closeHook(g.state, id, "answered");
  }
  assert.ok(findHook(g.state, "H1"), "the premise hook survives");
  assert.ok(g.state.sim.hooks!.length <= 61);
});

test("closing a hook records one op; replay doesn't apply its fact twice", () => {
  const g = setup();
  g.state.sim.hooks = [];
  openHook(g.state, "who amended the intake record");
  g.state.sim.ops = [];
  closeHook(g.state, "H1", "Dr. Kray");
  assert.deepEqual(g.state.sim.ops!.map((o) => o.op), ["hook.close"]);
});

test("migration is exact (near-duplicates are kept as they were) and all-or-nothing", () => {
  const g = setup();
  g.world.db.exec("delete from story; delete from story_fts;");
  g.state.sim.ops = [];
  // near-duplicates a repaired old save can hold, which addCanon would collapse
  g.state.sim.canon = [{ t: 1, fact: "the gate code is 4417 on the north door" }, { t: 2, fact: "the gate code is 4417 on the north side door" }];
  g.state.history = [{ t: 1, player: "x", dm: "y" }, { t: 2, player: {} as unknown as string, dm: "z" }]; // the second can't be stored
  assert.throws(() => migrateToLog(g.state, g.world));
  assert.equal(storyCount(g.world), 0, "nothing half-migrated");
  assert.ok(g.state.history, "the conversation is still in the save");
  g.state.history = [{ t: 1, player: "x", dm: "y" }];
  const before = derived(g.state);
  assert.equal(migrateToLog(g.state, g.world), true);
  g.state.turn = 5;
  rebuild(g.state, g.world);
  assert.deepEqual(derived(g.state), before);
  assert.equal(storyTurns(g.world, 0, 0)[0].dm, "y", "old history numbered after the turn: logged under the turn it was");
});

test("rebuild skips a row logged for a turn the saved state never reached (crash before save)", () => {
  const g = setup();
  g.state.sim.ops = [];
  g.state.turn = 3;
  addCanon(g.state, "logged but never saved");
  logTurn(g.world, g.state, { turn: 3, start: 0, player: "x", dm: "y" });
  rebuild(g.state, g.world);
  assert.ok(!g.state.sim.canon!.some((c) => c.fact === "logged but never saved"));
});

test("a turn's row carries the turn number its changes ran under", async () => {
  const g = setup();
  const prose = "She turns the slate toward you. One line is struck through near the top: a request for your intake log, sent from upstairs at 00:19 and cancelled minutes later by the sender, whose name she doesn't read aloud.";
  const decide = { outcome: "she shows the queue", changes: "c", progress: "the request", player_at: "at the desk", cycles_change: 0 };
  const { client } = fakeClient([{ decide }, prose]);
  const dm = new DungeonMaster(g.world, g.state, client, async () => ({ ms: 1, intent: "talk" }) as any, null, false, null);
  const t = g.state.turn;
  await dm.turn("I ask.", { onText: () => {} });
  const row = storyTurns(g.world).at(-1)!;
  assert.equal(row.turn, t);
  assert.ok(row.ops.filter((o) => o.op === "beat").every((o) => o.t === row.turn));
});

test("recall() searches every turn played, for the narrator's code", async () => {
  const g = setup();
  logTurn(g.world, g.state, { turn: 0, start: 0, player: "I take the ladle.", dm: "The ladle hangs on the hook by the stockpot." });
  logTurn(g.world, g.state, { turn: 1, start: 0, player: "I leave.", dm: "The street is wet." });
  const r = await runCode("return recall('ladle stockpot')", g.world, g.state);
  assert.equal(r.ok, true);
  assert.match(r.output, /T0: .*\[ladle\]/);
  assert.deepEqual(searchStory(g.world, "!!"), [], "no searchable words: no results, no error");
  assert.deepEqual(searchStory(g.world, 'ladle" OR 1=1 --'), searchStory(g.world, "ladle 1=1"), "query syntax can't be injected");
});

test("an overdue hook alone sends a decision back once, then it's accepted", async () => {
  const g = setup();
  g.state.sim.hooks = [];
  g.state.turn = 1;
  openHook(g.state, "who amended the intake record");
  g.state.turn = 1 + DEAD_TURNS;
  const prose = "You set the cup down on the counter. The carer glances at it, then at the door, and goes back to her slate; somewhere above, the lift settles with a long tired sigh and doesn't move again.";
  const d = { outcome: "x", changes: "the player rests", progress: "rest", player_at: "at the counter", cycles_change: 0 };
  const { client } = fakeClient([{ decide: d }, { decide: d }, prose]);
  const rejected: string[][] = [];
  const dm = new DungeonMaster(g.world, g.state, client, async () => ({ ms: 1, intent: "act" }) as any, null, false, null);
  assert.equal(await dm.turn("I set the cup down.", { onText: () => {}, onBeat: (e) => rejected.push(e) }), prose);
  assert.equal(rejected.length, 1);
  assert.match(rejected[0][0], /^hooks: H1/);
});
