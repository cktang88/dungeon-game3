/**
 * Regression tests for the bug-hunt findings (one test per finding, numbered
 * as in the review). Model-written code is sloppy by nature: wrong types,
 * nulls, partial objects. None of it may hang the game or corrupt a save.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type Anthropic from "@anthropic-ai/sdk";
import { passTime } from "../src/director.js";
import { DungeonMaster } from "../src/dm.js";
import { openGame } from "../src/game.js";
import { transition, TransitionError, type Mode } from "../src/machine.js";
import { parseVerdict, verdictHint } from "../src/referee.js";
import { runCode } from "../src/sandbox.js";
import { audit } from "../src/auditor.js";

function setup(explore = true) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "saltgrave-bug-"));
  const g = { ...openGame(dir, true), dir };
  if (explore) g.state.mode = { kind: "explore" };
  return g;
}
const run = (g: ReturnType<typeof setup>, code: string, ms = 3000) => runCode(code, g.world, g.state, ms);

test("#1 infinite loops time out, before or after await; never-resolving await is reported", async () => {
  const g = setup();
  const r0 = await run(g, "while(true){}", 300);
  assert.equal(r0.ok, false);
  const r2 = await run(g, "await new Promise(() => {}); return 1");
  assert.match(r2.output, /never resolved/);
  const r3 = await run(g, "const x = await read('npcs/auntie-wen.md'); return x.length > 10");
  assert.equal(r3.ok, true, r3.output);
  // `await null; while(true){}` must time out too. Run it in a child process:
  // node:test's own async hooks don't mix with vm termination of microtasks.
  const { spawnSync } = await import("node:child_process");
  const script = path.join(g.dir, "hang.mts");
  fs.writeFileSync(script, `import { openGame } from ${JSON.stringify(path.resolve("src/game.ts"))};
import { runCode } from ${JSON.stringify(path.resolve("src/sandbox.ts"))};
const g = openGame(${JSON.stringify(g.dir + "/child")}, true); g.state.mode = { kind: "explore" };
const r = await runCode("await null; while(true){}", g.world, g.state, 300);
console.log(r.ok ? "OK" : "TIMED_OUT");`);
  const t0 = Date.now();
  const child = spawnSync("npx", ["tsx", script], { encoding: "utf8", timeout: 30000 });
  assert.match(child.stdout, /TIMED_OUT/, child.stderr.slice(-500));
  assert.ok(Date.now() - t0 < 30000);
});

test("#2 null/partial objects written into live state are repaired, not fatal", async () => {
  const g = setup();
  const r = await run(g, "player.stats = null; player.reputation = null; player.clues = null; sim.clocks = null; player.flags = {}; player.flags.self = player.flags;");
  assert.equal(r.ok, true, r.output);
  assert.equal(g.state.player.stats.body, 0);
  assert.equal(typeof g.state.player.reputation, "object");
  assert.ok(Array.isArray(g.state.sim.clocks));
  assert.equal(g.save(), true, "circular flags don't crash save");
  const r2 = await run(g, "advance(30); return time");
  assert.equal(r2.ok, true, r2.output);
});

test("#3 NaN / string durations are rejected, clock stays valid", async () => {
  const g = setup();
  for (const bad of ["advance(undefined)", "advance('an hour')", "downtime('three', 'work')"]) {
    const r = await run(g, bad);
    assert.equal(r.ok, false, bad);
  }
  assert.ok(Number.isFinite(g.state.clock.day) && Number.isFinite(g.state.clock.minute));
  passTime(g.state, NaN);
  assert.ok(Number.isFinite(g.state.clock.minute));
});

test("#6/#7/#23 numeric args are validated (no NaN healing, no string concatenation, no negative take/pay)", async () => {
  const g = setup();
  g.state.player.hp = 5;
  for (const bad of ["damage(undefined)", "heal()", "pay(undefined)", "earn('lots')", "renown(undefined, 'x')", "take('x', -5)", "pay(-10)", "check('body', 25, 'abc')"]) {
    const r = await run(g, bad);
    assert.equal(r.ok, false, `${bad} should throw: ${r.output}`);
  }
  assert.equal(g.state.player.hp, 5);
  assert.equal(g.state.player.credits, 40);
  await run(g, "give('Ammo', 1); give('Ammo', '2'); renown(10, 'a'); renown('5', 'b'); heat('qd', 2); heat('qd', '1')");
  assert.equal(g.state.player.inventory.find((i) => i.name === "Ammo")?.qty, 3);
  assert.equal(g.state.player.renown, 15);
  assert.equal(g.state.player.heat.qd, 3);
});

test("#8 paths are canonical across write/read/exists/move/links", async () => {
  const g = setup();
  const r = await run(g, "write('locations/den', '---\\ntype: location\\nrealm: physical\\n---\\n# Den'); move('./locations//den'); return [exists('locations/den'), read('locations/den.md') !== null, player.location]");
  assert.equal(r.ok, true, r.output);
  assert.match(r.output, /true,\s*true,\s*"locations\/den\.md"/);
  g.world.write("\\npcs\\q.md", "# Q mentions npcs/auntie-wen.md");
  assert.ok(g.world.exists("npcs/q.md"));
});

test("#9 prose before a tool call is superseded (with a reset) by the final narration: the player and the DM's memory see one answer", async () => {
  const g = setup();
  const fake = fakeClient([
    [
      { type: "text", text: "The door creaks open. ", citations: null } as any,
      { type: "tool_use", id: "t1", name: "run_code", input: { code: "return 1" } } as any,
    ],
    [{ type: "text", text: "He waves you through.", citations: null } as any],
  ]);
  const dm = new DungeonMaster(g.world, g.state, fake.client, async () => null, null);
  let shown = "";
  let resets = 0;
  const out = await dm.turn("I knock.", { onText: (d) => (shown += d), onReset: () => ((shown = ""), resets++) });
  assert.equal(out.trim(), "He waves you through.");
  assert.equal(resets, 1);
  assert.equal(shown.trim(), out.trim(), "what the player sees matches the narration");
  assert.equal(g.state.recent.at(-1)!.dm.trim(), "He waves you through.");
});

test("#10 ls/grep: lore routing is exact; prefixes are case-sensitive, no wildcards", () => {
  const g = setup();
  g.world.write("lorekeepers/vela.md", "# Vela the archive keeper");
  assert.deepEqual(g.world.ls("lorekeepers/"), ["lorekeepers/vela.md"]);
  assert.ok(g.world.grep("archive", { dir: "lorekeepers/" }).every((h) => h.file.startsWith("lorekeepers/")));
  assert.deepEqual(g.world.ls("lore/secret/"), ["lore/secret/mystery.md"]);
  assert.ok(g.world.grep("Choir", { dir: "lore/secret/" }).every((h) => h.file === "lore/secret/mystery.md"));
  assert.deepEqual(g.world.ls("NPCS/"), []);
  g.world.write("a_b/x.md", "# x");
  g.world.write("aXb/y.md", "# y");
  assert.deepEqual(g.world.ls("a_b/"), ["a_b/x.md"]);
});

test("#11 referee: null scores and missing stat don't crash or suggest check('undefined')", () => {
  const v = parseVerdict({ risk: { type: "score", score: null as any }, stat: { type: "refusal" } } as any, 1);
  assert.doesNotThrow(() => verdictHint(v));
  const v2 = parseVerdict({ risk: { type: "score", score: 2 } }, 1);
  assert.equal(v2.suggestedDc, null);
  assert.doesNotMatch(verdictHint(v2), /undefined/);
});

test("#12 combat input validation", () => {
  let m: Mode = { kind: "explore" };
  assert.throws(() => transition(m, { type: "START_COMBAT", enemies: [{ name: "Brute", hp: "tough" as any, threat: 2 }] }), TransitionError);
  m = transition(m, { type: "START_COMBAT", enemies: [{ name: "Brute", hp: 30, threat: 2 }] });
  assert.throws(() => transition(m, { type: "HIT_ENEMY", name: "Brute" } as any), TransitionError);
  assert.throws(() => transition(m, { type: "HIT_ENEMY", name: "Brute", damage: -5 }), TransitionError);
  assert.equal(m.kind, "combat");
});

test("#13 death rules: no death in creation, no heal while dead, RESTORE only via restore()", async () => {
  const g = setup(false);
  await run(g, "damage(50, 'fall')");
  assert.equal(g.state.mode.kind, "creation");
  assert.equal(g.state.player.hp, 1);
  g.state.mode = { kind: "explore" };
  await run(g, "damage(50, 'fall')");
  assert.equal(g.state.mode.kind, "dead");
  assert.equal((await run(g, "heal(5)")).ok, false);
  assert.equal((await run(g, "send({type:'RESTORE'})")).ok, false);
  assert.equal((await run(g, "restore()")).ok, true);
  assert.ok(g.state.player.debt > 0);
});

test("#14 clock(): defaults survive explicit undefined; bad segments rejected; string perDay can't skew the pulse", async () => {
  const g = setup();
  const r = await run(g, "clock({id:'x', faction:'house-vey', name:'X', segments:4, perDay: undefined, onFill:'boom'}); return sim.clocks.find(c => c.id==='x').perDay");
  assert.match(r.output, /0\.4/);
  assert.equal((await run(g, "clock({id:'y', faction:'house-vey', name:'Y', onFill:'boom'})")).ok, false);
  g.state.sim.clocks[0].perDay = "0.5" as any;
  await run(g, "return 1"); // sanitize repairs it
  assert.equal(typeof g.state.sim.clocks[0].perDay, "number");
});

test("#15/#16 reveal can go deeper than L3 but never re-awards; resolve/beat on finished threads rejected", async () => {
  const g = setup();
  await run(g, "reveal('halden-ito', 4, 'a'); reveal('halden-ito', 4, 'b'); reveal('halden-ito', 4, 'c')");
  assert.equal(g.state.sim.reveals["halden-ito"], 4);
  assert.equal(g.state.player.renown, 8, "awarded once for L4");
  assert.equal(g.state.sim.registry.factions["halden-ito"].meta?.maxLayer, 4);
  assert.equal((await run(g, "resolve('tideline', 'done')")).ok, true);
  const renown = g.state.player.renown;
  assert.equal((await run(g, "resolve('tideline', 'again')")).ok, false);
  assert.equal((await run(g, "beat('tideline', 'more')")).ok, false);
  assert.equal(g.state.player.renown, renown);
});

test("registry: every seeded list is extensible and survives repair/save", async () => {
  const g = setup();
  // new faction via rep(), keeps rep through repair; auditor accepts it too
  await run(g, "rep('the-heron-court', 2)");
  assert.equal(g.state.player.reputation["the-heron-court"], 2);
  assert.ok(g.state.sim.registry.factions["the-heron-court"]);
  // new stat: survives repair, check() works
  const r = await run(g, "register('stats', {id:'faith', desc:'belief that moves people'}); player.stats.faith = 3; return check('faith', 5).total >= 4");
  assert.equal(r.ok, true, r.output);
  assert.equal(g.state.player.stats.faith, 3);
  // new realm + unlimited frontier
  await run(g, "write('locations/choir/inside.md', '---\\ntype: location\\nrealm: inside-the-choir\\ndepth: 12\\n---\\n# Inside'); move('locations/choir/inside.md')");
  assert.equal(g.state.player.realm, "inside-the-choir");
  assert.equal(g.state.player.frontier["inside-the-choir"], 12);
  // new thread kind keeps its kind; resolve renown from registry
  await run(g, "thread({id:'rival', title:'The Rival', kind:'rivalry', next:'they strike back'})");
  assert.equal(g.state.sim.threads.find((t) => t.id === "rival")?.kind, "rivalry");
  // scene mode with a new scene type
  const sc = await run(g, "send({type:'START_SCENE', sceneType:'auction', participants:['npcs/zed.md','npcs/auntie-wen.md']}); return mode");
  assert.equal(sc.ok, true, sc.output);
  assert.equal(g.state.mode.kind, "scene");
  assert.ok(g.state.sim.registry.sceneTypes.auction);
  await run(g, "send({type:'END_SCENE'})");
  // threat has no upper cap
  const t = await run(g, "send({type:'START_COMBAT', enemies:[{name:'Deep thing', hp:40, threat:9}]}); return mode.enemies[0].threat");
  assert.match(t.output, /return:\n9/);
  // all of it survives a save + reload
  g.save();
  g.world.close();
  const again = openGame(g.dir);
  assert.equal(again.state.player.stats.faith, 3);
  assert.equal(again.state.player.reputation["the-heron-court"], 2);
  assert.ok(again.state.sim.registry.realms["inside-the-choir"]);
});

test("links: any document path joins the graph (minds/, species/, crews/ ...)", () => {
  const g = setup();
  g.world.write("minds/tallow.md", "# Tallow\nPatron of crews/night-ferry.md and species/heron-folk.md");
  assert.deepEqual(g.world.links("minds/tallow.md").out.sort(), ["crews/night-ferry.md", "species/heron-folk.md"]);
});

test("old saves migrate: {depth, layer} frontier and missing registry", () => {
  const g = setup();
  (g.state.player as any).frontier = { depth: -3, layer: 2 };
  delete (g.state.sim as any).registry;
  g.save();
  assert.deepEqual(g.state.player.frontier, { physical: 3, manifold: 2 });
  assert.ok(Object.keys(g.state.sim.registry.factions).length >= 15);
});

test("#17/#22 write(null) rejected; search limit clamped", async () => {
  const g = setup();
  const r = await run(g, "write('npcs/auntie-wen.md', read('npcs/nobody.md'))");
  assert.equal(r.ok, false);
  assert.match(g.world.read("npcs/auntie-wen.md")!, /Auntie Wen/);
  assert.ok(g.world.search("the kettle street noodle wen", { limit: -1 }).length <= 8);
});

test("#18 refusal still runs end-of-turn bookkeeping", async () => {
  const g = setup();
  const fake = fakeClient(
    [[{ type: "tool_use", id: "t1", name: "run_code", input: { code: "advance(120); give('Knife')" } } as any], []],
    ["tool_use", "refusal"],
  );
  const dm = new DungeonMaster(g.world, g.state, fake.client, async () => null, null);
  await dm.turn("something", { onText: () => {} });
  assert.equal(g.state.turn, 1);
  assert.equal(g.state.recent.length, 1);
});

test("#19 tool budget: roles always alternate (no consecutive user messages)", async () => {
  const g = setup();
  const tool = (i: number) => [{ type: "tool_use", id: `t${i}`, name: "run_code", input: { code: "return 1" } } as any];
  const script = [...Array.from({ length: 10 }, (_, i) => tool(i)), [{ type: "text", text: "Done.", citations: null } as any]];
  const fake = fakeClient(script);
  const dm = new DungeonMaster(g.world, g.state, fake.client, async () => null, null);
  assert.equal(await dm.turn("loop", { onText: () => {} }), "Done.");
  const last = fake.requests.at(-1)!;
  assert.equal(last.tool_choice.type, "none");
  const roles = last.messages.map((m: any) => m.role);
  for (let i = 1; i < roles.length; i++) assert.notEqual(roles[i], roles[i - 1], `consecutive ${roles[i]} at ${i}`);
});

test("#21 auditor normalizes sloppy JSON (string facts, non-array fields, debits logged)", async () => {
  const g = setup();
  const client = {
    messages: {
      create: async () => ({
        content: [{ type: "text", text: JSON.stringify({ facts: "met Ana", items_gained: "a knife", credits_delta: -30, heat: [{ who: "qd", delta: 1 }] }) }],
      }),
    },
  } as unknown as Pick<Anthropic, "messages">;
  const logs = await audit(client, g.world, g.state, { player: "x", narration: "y", codeLog: "" });
  assert.equal(g.state.player.credits, 10);
  assert.ok(logs.some((l) => /spent 30/.test(l)));
  assert.equal(g.state.player.heat.qd, 1);
  assert.doesNotMatch(g.world.read("journal.md")!, /\n- \[ledger\] m\n/);
});

test("#25 job/asset input validation", async () => {
  const g = setup();
  assert.equal((await run(g, "job({path:'cook', title:'cook', rank:'senior'})")).ok, false);
  assert.equal((await run(g, "asset({name:'stall', income:'lots'})")).ok, false);
  assert.equal((await run(g, "asset('stall')")).ok, false);
  assert.equal(g.state.player.assets.length, 0);
});

function fakeClient(script: Anthropic.ContentBlock[][], stops?: string[]) {
  const requests: any[] = [];
  let i = 0;
  const client = {
    messages: {
      stream(params: any) {
        requests.push(structuredClone(params));
        const n = i++;
        const content = script[n] ?? [];
        const handlers: Array<(d: string) => void> = [];
        return {
          on(ev: string, fn: (d: string) => void) {
            if (ev === "text") handlers.push(fn);
            return this;
          },
          async finalMessage() {
            for (const b of content) if (b.type === "text") handlers.forEach((h) => h(b.text));
            return { content, stop_reason: stops?.[n] ?? (content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn") };
          },
        };
      },
    },
  };
  return { client: client as unknown as Pick<Anthropic, "messages">, requests };
}

test("auditor records hirings and ambition progress the DM forgot", async () => {
  const g = setup();
  g.state.sim.threads.push({ id: "ambition", title: "Run a kitchen", kind: "path", status: "active", stage: 0, next: "get on a line", beats: [], involves: [], known: true, lastTurn: 0 });
  const client = {
    messages: {
      create: async () => ({
        content: [{ type: "text", text: JSON.stringify({ job: { path: "cook", title: "line hand", employer: "slow-kitchens", rank: 1, wage: 30 }, ambition_progress: "Wen put Dell on her line", credits_delta: 30 }) }],
      }),
    },
  } as unknown as Pick<Anthropic, "messages">;
  await audit(client, g.world, g.state, { player: "x", narration: "Wen puts you on the line and pays you 30 cycles for the rush.", codeLog: "" });
  assert.equal(g.state.player.occupation?.title, "line hand");
  assert.equal(g.state.player.occupation?.wage, 30);
  assert.equal(g.state.sim.threads.find((t) => t.id === "ambition")?.stage, 1);
  assert.equal(g.state.player.credits, 70);
});

test("careers branch: brief shows open directions; auditor grows them; unlisted directions count; spotlight budget", async () => {
  const g = setup();
  g.state.sim.threads.push({ id: "ambition", title: "Run a kitchen", kind: "path", status: "active", stage: 0, next: "get on a line", beats: [], involves: [], known: true, lastTurn: 0 });
  g.state.sim.career = {
    title: "From pot-washer to ?", position: { title: "pot-washer", wage: 20, employer: "slow-kitchens" }, history: [],
    branches: [
      { id: "b1-1", direction: "work the line", title: "line cook", wage: 35, milestone: "survive a dinner rush at Wen's" },
      { id: "b1-2", direction: "move food off the books", title: "kitchen smuggler", wage: 50, milestone: "run a crate of real lemons past the Tidewardens", fits: "sneaky" },
    ],
    firstRung: { who: "Auntie Wen", where: "her kitchen", task: "scrub the broth pot" },
  };
  const { directorBrief } = await import("../src/director.js");
  const brief = directorBrief(g.state);
  assert.match(brief, /CAREER[\s\S]*\[b1-2\] move food off the books → kitchen smuggler/);
  assert.match(brief, /If they look for a way forward/);
  const reply = (o: unknown) => ({ messages: { create: async () => ({ content: [{ type: "text", text: JSON.stringify(o) }] }) } }) as unknown as Pick<Anthropic, "messages">;
  await audit(reply({ branch_achieved: "b1-2" }), g.world, g.state, { player: "x", narration: "y", codeLog: "" });
  assert.equal(g.state.sim.career.position.title, "kitchen smuggler");
  assert.equal(g.state.player.occupation?.title, "kitchen smuggler");
  assert.equal(g.state.sim.replan, "kitchen smuggler: run a crate of real lemons past the Tidewardens");
  assert.equal(g.state.sim.career.branches.length, 1);
  await audit(reply({ branch_achieved: "started teaching knife skills to Undercroft kids" }), g.world, g.state, { player: "x", narration: "y", codeLog: "" });
  assert.match(g.state.sim.career.history.at(-1)!, /teaching knife skills/);
  const r = await run(g, "branch({direction:'open a night market', title:'market boss', milestone:'get 5 stalls to pay you rent'}); return grow('open a night market')");
  assert.equal(r.ok, true, r.output);
  assert.equal(g.state.sim.career.position.title, "market boss");
  await run(g, "beat('tideline','a'); beat('low-hum','b'); beat('wren','c')");
  assert.doesNotMatch(directorBrief(g.state), /SPOTLIGHT BUDGET SPENT/);
});

test("character arc: choices move a 4-axis compass; villain-to-good and gray are both possible", async () => {
  const g = setup();
  const { compassLabel } = await import("../src/state.js");
  assert.equal(compassLabel(g.state.player.arc), "unwritten");
  await run(g, "arc('beat a debtor and took his rent', {mercy:-2, means:-2}); arc('robbed a clinic', {mercy:-1, means:-2})");
  assert.match(compassLabel(g.state.player.arc), /ruthless/);
  // a turn toward good
  await run(g, "arc('gave the money to the Echo families', {mercy:2, loyalty:2}); arc('pulled a kid out of the flood', {mercy:2}); arc('protected a stranger', {mercy:2})");
  assert.match(compassLabel(g.state.player.arc), /kind/);
  assert.match(compassLabel(g.state.player.arc), /gray/, "kind but by-any-means = gray");
  assert.equal(g.state.player.arc.moments.length, 5);
  assert.equal((await run(g, "arc('x', {virtue: 3})")).ok, false);
  const reply = { messages: { create: async () => ({ content: [{ type: "text", text: JSON.stringify({ moment: { what: "lied to the marshal to protect Wen", shifts: { honesty: -2, loyalty: 2 } } }) }] }) } } as unknown as Pick<Anthropic, "messages">;
  await audit(reply, g.world, g.state, { player: "x", narration: "y", codeLog: "" });
  assert.equal(g.state.player.arc.compass.honesty, -2);
  const { directorBrief } = await import("../src/director.js");
  assert.match(directorBrief(g.state), /CHARACTER ARC: .*never lock them/);
});

test("pronouns default to they/them and survive repair; sheet carries them", async () => {
  const g = setup();
  assert.equal(g.state.player.pronouns, "they/them");
  await run(g, "player.pronouns = null");
  assert.equal(g.state.player.pronouns, "they/them");
  await run(g, "player.pronouns = 'he/him'");
  assert.equal(g.state.player.pronouns, "he/him");
});

test("mystery is opt-in: pull grows only from digging; personal clocks wait; brief adapts", async () => {
  const { directorBrief } = await import("../src/director.js");
  const g = setup();
  const qd = g.state.sim.clocks.find((c) => c.id === "qd-reacquire")!;
  const surge = g.state.sim.clocks.find((c) => c.id === "dark-night")!;
  passTime(g.state, 60 * 24 * 5);
  assert.equal(qd.filled, 0, "Quiet Division must not come for an un-curious player");
  assert.ok(surge.filled > 0, "distant world clocks keep running");
  let brief = directorBrief(g.state);
  assert.match(brief, /MYSTERY: not pulled \(0\)/);
  assert.doesNotMatch(brief, /Three Missing Days/);
  // ordinary play does not pull
  await run(g, "beat('ambition','took a shift'); advance(30)");
  assert.equal(g.state.sim.mysteryPull ?? 0, 0);
  // digging does
  await run(g, "clue('self-message','a message from myself'); clue('self-message','again')");
  assert.equal(g.state.sim.mysteryPull, 1, "a repeated clue doesn't count twice");
  await run(g, "reveal('halden-ito', 1)");
  assert.equal(g.state.sim.mysteryPull, 1, "public faces aren't secrets");
  await run(g, "reveal('halden-ito', 2); beat('tideline','found Mara')");
  assert.equal(g.state.sim.mysteryPull, 3);
  brief = directorBrief(g.state);
  assert.match(brief, /MYSTERY: pulled hard \(3\)/);
  passTime(g.state, 60 * 24 * 3);
  assert.ok(g.state.sim.clocks.find((c) => c.id === "qd-reacquire")!.filled > 0, "once they've dug, the conspiracy notices");
  const { repairState } = await import("../src/state.js");
  const copy = structuredClone(g.state) as any;
  copy.sim.mysteryPull = "lots";
  copy.sim.clocks[0].gate = -4;
  repairState(copy, { location: g.state.player.location });
  assert.equal(copy.sim.mysteryPull, 0);
  assert.ok(!("gate" in copy.sim.clocks[0]) || copy.sim.clocks[0].gate === undefined);
  assert.equal(JSON.parse(JSON.stringify(copy)).sim.clocks[0].gate, undefined);
});

test("career work keeps the off-path alarm quiet; fail streaks, trials and agenda payouts are handled", async () => {
  const { directorBrief, afterTurn } = await import("../src/director.js");
  const g = setup();
  // a gated clock can't be ticked by hand before the player digs
  const r = await run(g, "tick('qd-reacquire', 2)");
  assert.equal(r.ok, false);
  assert.match(r.output, /waits until they dig/);
  // two failed checks in a row -> the brief offers a way through
  g.state.sim.failStreak = 2;
  assert.match(directorBrief(g.state), /FAILED 2 CHECKS IN A ROW/);
  // the ledger saw a career scene: off-path doesn't climb
  g.state.sim.offPath = 5;
  g.state.turn = 10;
  g.state.sim.careerTurn = 10;
  afterTurn(g.state, 15, () => 0.99);
  assert.equal(g.state.sim.offPath, 0);
  // agenda resolved by the ledger, with the promised pay
  await run(g, "agenda('Brannoch pays 30 cycles once he signs', 60)");
  const id = g.state.sim.agenda![0].id;
  const before = g.state.player.credits;
  const reply = (o: unknown) => ({ messages: { create: async () => ({ content: [{ type: "text", text: JSON.stringify(o) }] }) } }) as unknown as Pick<Anthropic, "messages">;
  await audit(reply({ agenda_resolved: [{ id, paid: 30 }], career_scene: true, job: { title: "Pot wash (trial)", employer: "Brinehouse", wage: 0 } }), g.world, g.state, { player: "x", narration: "y", codeLog: "" });
  assert.equal(g.state.sim.agenda!.length, 0);
  assert.equal(g.state.player.credits, before + 30);
  assert.equal(g.state.player.occupation?.title, "Pot wash (trial)");
  // names already in use are listed so new NPCs don't collide
  assert.match(directorBrief(g.state, g.world), /NAMES IN USE/);
});

test("round 7: voice lint, mystery-free careers, owed money, unrolled setbacks, declined rungs", async () => {
  const { voiceLint, directorBrief } = await import("../src/director.js");
  assert.match(voiceLint("I put the forty cycles back in your account. You climbed the stairs and knocked.").join(), /"I"/);
  assert.match(voiceLint("You walked in. You climbed up. You knocked twice.").join(), /past tense/);
  assert.match(voiceLint("She drops a coin in your palm.").join(), /physical money/);
  assert.deepEqual(voiceLint('You climb the stairs. "I walked here," she says.'), []);
  const g = setup();
  // planner drops branches tied to the conspiracy while the player hasn't dug
  const { planCareer } = await import("../src/planner.js");
  g.state.player.flags.ambition = "Accord Registry clerk";
  let calls = 0;
  const plan = {
    messages: {
      create: async () => {
        calls++;
        const body = calls === 1
          ? { title: "t", position: { title: "nobody" }, branches: [{ direction: "orderly at Ninefold", title: "Halden-Ito intake aide", wage: 20, milestone: "m" }, { direction: "Registry runner", title: "floor runner", wage: 25, milestone: "carry ten files" }], first_rung: { who: "Odette", where: "Ninefold clinic", task: "watch the intake" } }
          : { title: "t", branches: [{ direction: "Registry runner", title: "floor runner", wage: 25, milestone: "carry ten files" }], first_rung: { who: "Clerk Ama Osei", where: "Registry Hill", task: "sort a morning's filings" } };
        return { content: [{ type: "text", text: JSON.stringify(body) }] };
      },
    },
  } as unknown as Pick<Anthropic, "messages">;
  const c = await planCareer(plan, g.world, g.state);
  assert.ok(c && c.branches.every((b) => !/ninefold|halden/i.test(JSON.stringify(b))));
  assert.equal(calls, 2, "a dropped first rung is asked for again");
  assert.match(c!.firstRung!.where, /Registry/);
  g.state.sim.career = c!;
  const reply = (o: unknown) => ({ messages: { create: async () => ({ content: [{ type: "text", text: JSON.stringify(o) }] }) } }) as unknown as Pick<Anthropic, "messages">;
  const debt0 = g.state.player.debt;
  await audit(reply({ owed: [{ to: "Mags", amount: 20 }], setback: true, declined_rung: "refused to rob the neighbour" }), g.world, g.state, { player: "x", narration: "y", codeLog: "" });
  assert.equal(g.state.player.debt, debt0 + 20);
  assert.equal(g.state.sim.failStreak, 1);
  assert.match(g.state.sim.replan ?? "", /declined/);
  // a held job is GRANTED, never re-gated
  g.state.player.occupation = { path: "civic", title: "floor runner", employer: "Accord Registry", rank: 0, wage: 25 } as any;
  assert.match(directorBrief(g.state), /GRANTED: they hold "floor runner"/);
});

test("round 8: arc shapes, first rungs that fit, momentum, backstory jobs, gate stalls, motif and mechanics lint", async () => {
  const { arcShape } = await import("../src/state.js");
  const { rungFits } = await import("../src/planner.js");
  const { voiceLint, directorBrief } = await import("../src/director.js");
  assert.deepEqual(arcShape("start as a ruthless enforcer for a crime family, then slowly turn against them"), { dark: true, turn: true, manifold: false });
  assert.equal(arcShape("become a Manifold worldbuilder").manifold, true);
  assert.equal(arcShape("cook my way to my own kitchen").dark, false);
  const g = setup();
  g.state.player.flags.ambition = "legendary thief";
  assert.equal(rungFits(g.state, { who: "Sable", where: "the Glasshill market", task: "lift a purse from a fat Exchange trader" }), true);
  assert.equal(rungFits(g.state, { who: "Sable", where: "the Guild", task: "count birds for the survey, honestly" }), false);
  assert.equal(rungFits(g.state, { who: "Sable", where: "a pawnshop", task: "steal a ledger without hurting anyone" }), false);
  g.state.player.flags.ambition = "Manifold worldbuilder";
  assert.equal(rungFits(g.state, { who: "Odalys", where: "the cradle repair bay", task: "trace a fault in a pod" }), true, "a cradle is the way in");
  assert.equal(rungFits(g.state, { who: "Wen", where: "Wen's kitchen", task: "wash dishes" }), false);
  // momentum after two failures
  g.state.sim.failStreak = 2;
  const r = await run(g, "return check('wits', 10)");
  assert.doesNotMatch(r.output, /momentum/);
  // a creation-time job is backstory; a real hire afterwards is progress
  g.state.mode = { kind: "creation" };
  await run(g, "job({title:'dishwasher', employer:'Wen', wage:3})");
  assert.equal(g.state.player.occupation?.backstory, true);
  g.state.mode = { kind: "explore" };
  g.state.turn = 4;
  assert.match(directorBrief(g.state), /BACKSTORY JOB/);
  assert.doesNotMatch(directorBrief(g.state), /MANIFOLD AMBITION/);
  const renown0 = g.state.player.renown;
  await run(g, "job({title:'stall-dresser', employer:'Builders Row', wage:15})");
  assert.ok(!g.state.player.occupation?.backstory);
  assert.equal(g.state.player.renown, renown0 + 2);
  // gatekeepers stacking conditions
  g.state.sim.gateStall = 2;
  assert.match(directorBrief(g.state), /DECIDE NOW/);
  assert.match(voiceLint("Your roll came up short, so she shakes her head.").join(), /mechanics/);
  assert.match(voiceLint("I'm narrating the fallout.").join(), /"I"/);
});
