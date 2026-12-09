/**
 * Decide first, then write: the hidden beat is checked against the record
 * before any prose reaches the player.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { beatFromInput, checkBeat, commitBeat, parseBeat, proseDefect, unvettedTimes } from "../src/beat.js";
import { whereLine } from "../src/continuity.js";
import { recentTurns, storyTurns } from "../src/story.js";
import { DungeonMaster } from "../src/dm.js";
import { openGame } from "../src/game.js";
import { syncPeople } from "../src/people.js";
import { addCanon } from "../src/state.js";
import { addTimeline } from "../src/timeline.js";

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "saltgrave-beat-"));
  const g = openGame(dir, true);
  g.state.mode = { kind: "explore" };
  g.state.player.name = "Ines Vale";
  g.state.clock = { day: 2, minute: 90 } as typeof g.state.clock; // Day 2 01:30
  syncPeople(g.state, g.world);
  return g;
}
const ctx = { action: true, recentChanges: [] as string[] };
const at = (day: number, h: number, m = 0) => day * 1440 + h * 60 + m;

test("a beat parses into its decisions", () => {
  const b = parseBeat(`
outcome: the carer checks the queue and finds the cancelled request
new: request reference = RQ-4471; the queue slate = face down on her knee
times: 00:19 = a records request for the Room 4 intake log came from upstairs; three days ago = the player arrived
reveals: the night carer: the request was cancelled <- she can see the night desk queue
changes: the player learns someone upstairs pulled and cancelled their intake log
`);
  assert.deepEqual(b.news, [{ thing: "request reference", detail: "RQ-4471" }, { thing: "the queue slate", detail: "face down on her knee" }]);
  assert.equal(b.times.length, 2);
  assert.deepEqual(b.reveals[0], { who: "the night carer", what: "the request was cancelled", source: "she can see the night desk queue" });
  assert.match(b.changes, /cancelled their intake log/);
  assert.deepEqual(parseBeat("new: none\ntimes: none\nreveals: none\nchanges: x").news, []);
});

test("times that contradict the timeline, or tell the future as past, are rejected", () => {
  const g = setup();
  addTimeline(g.state, at(2, 0, 19), "a records request for the Room 4 intake log came from upstairs");
  addTimeline(g.state, at(2, 9, 0), "the player's post-Recall review in Room 9B");
  const errs = checkBeat(parseBeat(`outcome: x
times: 00:40 = the records request for the Room 4 intake log came from upstairs; 09:00 = the review was missed; 01:00 = the post-Recall review in Room 9B was held
changes: something`), g.state, ctx);
  assert.ok(errs.some((e) => /fixed at Day 2 \(Tuesday\), 00:19/.test(e)), errs.join("\n"));
  assert.ok(errs.some((e) => /told as past, but .*09:00 is still ahead/.test(e)), errs.join("\n"));
  assert.ok(errs.some((e) => /UPCOMING/.test(e)), errs.join("\n"));
  assert.deepEqual(checkBeat(parseBeat("outcome: x\ntimes: 00:19 = a records request for the Room 4 intake log came from upstairs\nchanges: y"), g.state, ctx), []);
});

test("re-telling an established specific differently is rejected; reveals need a source; the familiar's channel is private", () => {
  const g = setup();
  addCanon(g.state, "the old man's ladle: hangs on the hook by the stockpot");
  const errs = checkBeat(parseBeat(`outcome: x
new: the old man's ladle = a wooden spoon in the drawer
reveals: Odette: the vault is Tessaly Sound <- overheard the player's familiar; Wen: Bao went out at ten <- none
changes: y`), g.state, ctx);
  assert.ok(errs.some((e) => /record already says: "the old man's ladle/.test(e)), errs.join("\n"));
  assert.ok(errs.some((e) => /Odette can't know .* from the player's familiar/.test(e)), errs.join("\n"));
  assert.ok(errs.some((e) => /Wen reveals .* how do they know/.test(e)), errs.join("\n"));
});

test("a turn where nothing changes, or the same thing as the last two turns, is a stall", () => {
  const g = setup();
  assert.match(checkBeat(parseBeat("outcome: she refuses\nchanges: none"), g.state, ctx).join(), /something must change/);
  const same = "the clerk refuses again without a signed request from the director";
  assert.match(checkBeat(parseBeat(`outcome: no\nchanges: ${same}`), g.state, { action: true, recentChanges: [same, "the clerk refuses without a signed request from the director"] }).join(), /same as the last two turns/);
  // a question to the game itself isn't held to that
  assert.deepEqual(checkBeat(parseBeat("outcome: answered\nchanges: none"), g.state, { action: false, recentChanges: [] }), []);
});

test("an accepted beat is committed in the narrator's own words; prose times it didn't decide are caught", () => {
  const g = setup();
  const b = parseBeat("outcome: x\nnew: request reference = RQ-4471\ntimes: 00:19 = a records request came from upstairs\nchanges: y");
  commitBeat(b, g.state);
  assert.ok(g.state.sim.canon!.some((c) => c.fact === "request reference: RQ-4471"));
  assert.ok(g.state.sim.timeline!.some((e) => e.at === at(2, 0, 19)));
  assert.deepEqual(unvettedTimes("The request came at 00:19, and it's 01:30 now.", b, g.state), []);
  assert.deepEqual(unvettedTimes("A second request came at 00:52.", b, g.state), ["00:52"]);
});

type Reply = string | { decide: Record<string, unknown> };
function fakeClient(replies: Reply[]) {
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
            for (let i = 0; i < r.length; i += 7) handlers.forEach((h) => h(r.slice(i, i + 7)));
            return { content: [{ type: "text", text: r }], stop_reason: "end_turn" };
          },
        };
      },
    },
  } as any;
  return { client, requests };
}

test("live turn: decide() comes first, a bad decision is redone unseen, and the good one is committed", async () => {
  const g = setup();
  addTimeline(g.state, at(2, 0, 19), "a records request for the Room 4 intake log came from upstairs");
  const prose = "The night carer turns her slate so you can see the queue. One line near the top is struck through: a request for the Room 4 intake log, sent from upstairs at 00:19 and cancelled three minutes later by the sender. She taps the cancelled line with one finger and doesn't say whose name was on it. Behind her, the clinic's voice hums and says nothing at all.";
  const { client, requests } = fakeClient([
    { decide: { outcome: "she shows the queue", times: [{ when: "00:40", what: "a records request for the Room 4 intake log came from upstairs" }], changes: "the player sees the cancelled request" } },
    {
      decide: {
        outcome: "she shows the queue",
        new: [{ thing: "the cancelled line", detail: "struck through near the top of the queue" }],
        times: [{ when: "00:19", what: "a records request for the Room 4 intake log came from upstairs" }],
        reveals: [{ who: "the night carer", what: "the request was cancelled", source: "she can see the night desk queue" }],
        changes: "the player sees the cancelled request",
      },
    },
    prose,
  ]);
  let seen = "";
  const rejected: string[][] = [];
  const dm = new DungeonMaster(g.world, g.state, client, async () => ({ ms: 1, intent: "talk" }) as any, null, false, null);
  const out = await dm.turn("I ask the carer whether anyone asked about my file tonight.", { onText: (t) => (seen += t), onBeat: (e) => rejected.push(e) });
  assert.equal(rejected.length, 1);
  assert.match(rejected[0].join(), /fixed at .*00:19/);
  assert.equal(seen, prose);
  assert.equal(out, prose);
  // forced to decide until accepted, free to write after
  assert.deepEqual(requests.map((r) => r.tool_choice.type), ["any", "any", "auto"]);
  assert.equal(requests[0].tools[0].name, "decide");
  assert.match(JSON.stringify(requests[1].messages.at(-1)), /Not accepted/);
  assert.match(JSON.stringify(requests[2].messages.at(-1)), /Accepted and recorded/);
  assert.ok(g.state.sim.canon!.some((c) => /cancelled line: struck through/.test(c.fact)));
  assert.equal(recentTurns(g.world, 1e6).at(-1)!.dm, prose, "the logged narration is the prose alone");
  assert.equal((storyTurns(g.world).at(-1)!.decision as { outcome: string }).outcome, "she shows the queue", "the accepted decision is logged with the turn");
});

test("a tool call written out as text is redone, never shown", async () => {
  const g = setup();
  const prose = "You set the cup down. The carer glances at it, then at the door, and goes back to her slate without a word; the queue scrolls on, line after line of night requests nobody upstairs will read before morning.";
  const { client } = fakeClient(['<run_code>{"code":"return 1"}</run_code> You set the cup down.', prose]);
  let seen = "";
  const dm = new DungeonMaster(g.world, g.state, client, async () => ({ ms: 1, intent: "act" }) as any, null, false, null);
  const out = await dm.turn("I put the cup down.", { onText: (t) => (seen += t), onReset: () => (seen = "") });
  assert.equal(out, prose);
  assert.doesNotMatch(seen, /run_code/);
});

test("a reveals line that isn't a 'who: what' reveal is not held to a source", () => {
  const g = setup();
  assert.deepEqual(checkBeat(parseBeat("outcome: x\nreveals: she turns the screen away after a glance at a line she doesn't read aloud\nchanges: y"), g.state, ctx), []);
});

test("a new specific is only checked against one committed under the same name", () => {
  const g = setup();
  addCanon(g.state, "familiar's contact record: pod housing office and Wickham Stack dispatch depot only");
  assert.deepEqual(checkBeat(parseBeat("outcome: x\nnew: Wickham Stack pod run = about twenty minutes to Carrow Yard\nchanges: y"), g.state, ctx), []);
});

test("this turn's own events may run ahead of the starting clock; people know things about themselves", () => {
  const g = setup();
  assert.deepEqual(checkBeat(parseBeat("outcome: x\ntimes: 01:36 = the ticket query was filed\nreveals: Odette: she doesn't handle facilities <- none\nchanges: y"), g.state, ctx), []);
});

test("reading something off a record in front of them is its own source", () => {
  const g = setup();
  assert.deepEqual(checkBeat(parseBeat("outcome: x\nreveals: night clerk: the Friday 03:04 override has no badge and no name on the slate\nchanges: y"), g.state, ctx), []);
});

test("one shared word doesn't make two events the same", () => {
  const g = setup();
  addTimeline(g.state, at(2, 0, 41), "ticket query filed from Recovery Room 4");
  assert.deepEqual(checkBeat(parseBeat("outcome: x\ntimes: 01:15 = this query\nchanges: y"), g.state, ctx), []);
});

test("a one-word name doesn't match a longer specific that shares the word", () => {
  const g = setup();
  addCanon(g.state, "the night carer's vitals round: she comes to Recovery Room 4 at 00:35 with a tablet");
  assert.deepEqual(checkBeat(parseBeat("outcome: x\nnew: NIGHT-3 = shared night-rota dispatch code\nchanges: y"), g.state, ctx), []);
});

test("the decision commits where the player stands and what they paid; the balance stays code's", () => {
  const g = setup();
  g.state.player.credits = 90;
  const b = beatFromInput({ outcome: "the clerk reads the log", changes: "the consignee is named", player_at: "at the gate clerk's grille, Tallow stacks", cycles_change: -40 });
  assert.deepEqual(checkBeat(b, g.state, { ...ctx, startCredits: 90 }), []);
  const now = commitBeat(b, g.state, 90);
  assert.equal(g.state.player.credits, 50);
  assert.match(now, /grille.*balance 50 cycles/);
  assert.equal(g.state.sim.spot?.at, "at the gate clerk's grille, Tallow stacks");
  assert.match(whereLine(g.state, g.world), /RIGHT NOW the player is at the gate clerk's grille/);
  // code already took the money: the decision must agree, and isn't applied twice
  const b2 = beatFromInput({ outcome: "x", changes: "y", player_at: "same", cycles_change: -30 });
  assert.match(checkBeat(b2, g.state, { ...ctx, startCredits: 90 }).join(), /already moved the balance by -40/);
  // can't pay what they don't have
  assert.match(checkBeat(beatFromInput({ outcome: "x", changes: "y", cycles_change: -80 }), g.state, { ...ctx, startCredits: 50 }).join(), /only 50 cycles/);
});

test("unshowable prose: markup, first-person narration, doubled articles; dialogue in the first person is fine", () => {
  assert.match(proseDefect('<run_code>{"code":"x"}</run_code> You wait.') ?? "", /tool call/);
  assert.match(proseDefect("I'd like the night carer to hear that you're staying, so I asked the voice.") ?? "", /first person/);
  assert.match(proseDefect("The lane runs behind the the laundry.") ?? "", /doubled article/);
  assert.equal(proseDefect('She looks up. "I know who you are," she says. "I saw you come in."'), null);
});

test("a wait that skips hours is handed to the narrator with what came due on the way", async () => {
  const g = setup(); // Day 2 01:30
  addTimeline(g.state, at(2, 7, 10), "the director's compliance query will be filed");
  g.state.turn = 5;
  const prose = "You sit with the night carer through the slow hours. The windows grey, the kitchens across the street light up one by one, and at ten past seven a tone sounds upstairs: the query has gone in. She hears it too, and looks at you, and goes back to her slate without a word, her beads quiet in her lap.";
  const { client, requests } = fakeClient([
    { decide: { outcome: "you wait", changes: "the morning comes", player_at: "on the ground floor beside the carer", cycles_change: 0 } },
    prose,
  ]);
  // the model's code advanced the clock before deciding
  const fake = client.messages.stream;
  let first = true;
  client.messages.stream = (req: any) => {
    if (first) {
      first = false;
      g.state.clock = { day: 2, minute: 7 * 60 + 15 } as typeof g.state.clock;
    }
    return fake(req);
  };
  const dm = new DungeonMaster(g.world, g.state, client, async () => ({ ms: 1, intent: "act" }) as any, null, false, null);
  await dm.turn("I go down and wait with her until seven.", { onText: () => {} });
  const result = JSON.stringify(requests[1].messages.at(-1));
  assert.match(result, /5 h 45 min after the turn began: show that time passing/);
  assert.match(result, /CAME DUE.*compliance query will be filed/);
});

test("three action turns running with no progress is a wall, however each refusal is worded", () => {
  const g = setup();
  const b = beatFromInput({ outcome: "the clerk says a staff signer is needed", changes: "the player is sent to the floor supervisor", progress: "none", player_at: "at the desk", cycles_change: 0 });
  assert.match(checkBeat(b, g.state, { ...ctx, recentProgress: ["none", "none"] }).join(), /third turn running/);
  assert.deepEqual(checkBeat(b, g.state, { ...ctx, recentProgress: ["the amendment's timestamp", "none"] }), []);
});

test("a position the player's input doesn't explain is sent back (the pod-to-clinic slide)", () => {
  const g = setup();
  const b = (at: string) => beatFromInput({ outcome: "x", changes: "y", progress: "z", player_at: at, cycles_change: 0 });
  // they rode off in a pod last turn
  commitBeat(b("inside a clinic-booked pod, leaving Kettle Street for Wickham Stack"), g.state);
  const ctx = (input: string) => ({ action: true, recentChanges: [], input });
  // asking a question doesn't put them back in the room they left
  assert.match(checkBeat(b("Ninefold Recall Clinic — Recovery Room 4, standing by the door"), g.state, ctx("ask familiar about the wickham address")).join(), /^player_at:/);
  // restating the same place in other words is fine
  assert.deepEqual(checkBeat(b("in the clinic-booked pod bound for Wickham Stack"), g.state, ctx("ask familiar about the wickham address")), []);
  // moving is fine
  assert.deepEqual(checkBeat(b("the lobby of Wickham Stack"), g.state, ctx("get out of the pod and go inside")), []);
  // without the input, nothing to judge by
  assert.deepEqual(checkBeat(b("Recovery Room 4"), g.state, { action: true, recentChanges: [] }), []);
});

test("the record's internal day numbers don't reach the prose", () => {
  assert.match(proseDefect("The notice came from Depot Dispatch, Day -5 at 02:47.") ?? "", /internal day number/);
  assert.match(proseDefect("It came in at 23:52 on Day 1. Ninefold thanks you.") ?? "", /internal day number/);
  assert.equal(proseDefect("It came in at 23:52 on Friday. Ninefold thanks you."), null);
  assert.equal(proseDefect("Day breaks over the dry canal, and 1 drone hums past."), null);
});
