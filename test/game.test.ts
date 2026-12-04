import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type Anthropic from "@anthropic-ai/sdk";
import { MODEL } from "../src/config.js";
import { afterTurn, directorBrief, passTime, repeatedPhrases } from "../src/director.js";
import { DungeonMaster } from "../src/dm.js";
import { openGame } from "../src/game.js";
import { transition, TransitionError, type Mode } from "../src/machine.js";
import { roll, runCode } from "../src/sandbox.js";
import { tierOf } from "../src/state.js";
/** This turn's request message (the one carrying the scene context), whatever history precedes it. */
const turnMsg = (req: any) => req.messages.find((m: any) => m.role === "user" && Array.isArray(m.content) && m.content.some((b: any) => typeof b.text === "string" && b.text.startsWith("<mode>")));

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "saltgrave-"));
  return { ...openGame(dir, true), dir };
}

test("state machine: legal and illegal transitions, DEFEAT", () => {
  let m: Mode = { kind: "creation" };
  assert.throws(() => transition(m, { type: "TALK", npc: "npcs/x.md" }), TransitionError);
  m = transition(m, { type: "BEGIN" });
  m = transition(m, { type: "START_COMBAT", enemies: [{ name: "Drone", hp: 5, threat: 2 }, { name: "Eel", hp: 3, threat: 1 }] });
  assert.throws(() => transition(m, { type: "TALK", npc: "npcs/x.md" }), TransitionError);
  m = transition(m, { type: "HIT_ENEMY", name: "eel", damage: 5 });
  assert.equal(m.kind === "combat" && m.enemies.length, 1);
  m = transition(m, { type: "DEFEAT", name: "drone", how: "surrendered" });
  assert.equal(m.kind, "explore");
});

test("dice", () => {
  for (let i = 0; i < 200; i++) {
    const r = roll("2d6+1");
    assert.ok(r.total >= 3 && r.total <= 13);
  }
  assert.throws(() => roll("banana"));
});

test("store: seed imported, search ranks fuzzy recall, lore indexed by section, read-only lore", () => {
  const { world } = setup();
  assert.ok(world.count() >= 10);
  const hits = world.search("woman noodle kitchen husband came back wrong", { type: "npc" });
  assert.equal(hits[0]?.path, "npcs/auntie-wen.md", JSON.stringify(hits));
  const lore = world.search("futarchy prediction markets laws", { dir: "lore/" });
  assert.ok(lore.some((h) => h.path === "lore/factions.md" || h.path === "lore/setting.md"), JSON.stringify(lore));
  assert.ok(world.grep("TIDELINE").some((h) => h.file === "lore/secret/mystery.md"));
  assert.throws(() => world.write("lore/hack.md", "x"));
  assert.throws(() => world.write("../etc/x.md", "x"));
  assert.ok(world.section("lore/factions.md", "the-exchange")?.includes("Long Shorts"));
});

test("store: link graph from mentioned paths; patch/append keep index fresh", () => {
  const { world } = setup();
  const l = world.links("locations/saltgrave/kettle-street.md");
  assert.ok(l.out.includes("npcs/auntie-wen.md"));
  assert.ok(l.in.includes("locations/saltgrave/ninefold-clinic.md"));
  world.write("npcs/zed.md", "---\ntype: npc\nname: Zed\n---\n# Zed\nsells heron eggs by the tide gate. Friend of npcs/auntie-wen.md");
  assert.equal(world.search("heron eggs")[0].path, "npcs/zed.md");
  world.append("npcs/zed.md", "## Memory\n- player bought a lemon tart");
  assert.equal(world.search("lemon tart")[0].path, "npcs/zed.md");
  assert.ok(world.links("npcs/auntie-wen.md").in.includes("npcs/zed.md"));
});

test("persistence: state + world survive reopen", () => {
  const { world, state, save, dir } = setup();
  state.player.name = "Ash";
  world.write("locations/x/new.md", "# New place");
  save();
  world.close();
  const again = openGame(dir);
  assert.equal(again.state.player.name, "Ash");
  assert.ok(again.world.exists("locations/x/new.md"));
});

test("code mode: DM code mutates state and world", async () => {
  const { world, state } = setup();
  const res = await runCode(
    `
    send({type:"BEGIN"});
    player.name = "Ash";
    give("folding knife", 1, "cuts rope");
    write("locations/saltgrave/new-alley.md", "---\\ntype: location\\nname: New Alley\\nrealm: physical\\ndepth: -2\\n---\\n# New Alley\\nwet.");
    move("locations/saltgrave/new-alley.md");
    clue("self-message", "I left myself a warning");
    return search("new alley").map(h => h.path);
  `,
    world,
    state,
  );
  assert.equal(res.ok, true, res.output);
  assert.equal(state.player.location, "locations/saltgrave/new-alley.md");
  assert.equal(state.player.frontier.physical, 2, "descent tracked");
  assert.ok(state.player.renown > 0, "discovery grants renown");
  assert.match(world.read("clues.md")!, /self-message/);
});

test("life paths: job, promotion, assets, downtime economy", async () => {
  const { world, state } = setup();
  state.mode = { kind: "explore" };
  const r = await runCode(
    `
    job({path:"cook", title:"line cook", employer:"slow-kitchens", rank:0, wage:30});
    asset({name:"rooftop lemon garden", kind:"property", income:5});
    const d = downtime(7, "a week of dinner rushes");
    job({rank:1, title:"sous chef", wage:60});
    heat("civic-steward", 2);
    return d;
  `,
    world,
    state,
  );
  assert.equal(r.ok, true, r.output);
  assert.equal(state.clock.day, 8);
  assert.equal(state.player.credits, 40 + 7 * (20 + 30 + 5));
  assert.equal(state.player.occupation?.title, "sous chef");
  assert.ok(state.player.renown >= 3, "promotion grants renown");
  assert.equal(state.player.heat["civic-steward"], 2);
  assert.match(world.read("journal.md")!, /downtime 7d/);
});

test("director: clocks fire world events over time; brief surfaces them; reveal builds codex", async () => {
  const { world, state } = setup();
  state.mode = { kind: "explore" };
  const rep = passTime(state, 1440 * 30, () => 0); // 30 days, always round down
  assert.ok(rep.fired.length >= 5, `fired ${rep.fired.length}`);
  const brief = directorBrief(state);
  assert.match(brief, /WORLD EVENTS not yet surfaced/);
  assert.match(brief, /FACTIONS WITH NO RUNNING CLOCK/);
  const ev = rep.fired[0].id;
  const r = await runCode(
    `
    surface("${ev}");
    clock({id:"qd-2", faction:"halden-ito", name:"Quiet Division escalates", segments:4, onFill:"QD raids the player's pod"});
    tick("qd-2", 4);
    reveal("halden-ito", 1, "Vintage memories have no disclosed source");
    thread({id:"my-kitchen", title:"A Kitchen of My Own", kind:"path", next:"find a space"});
    beat("my-kitchen", "signed a lease", "first service");
    return sim.events.filter(e => !e.surfaced).length;
  `,
    world,
    state,
  );
  assert.equal(r.ok, true, r.output);
  assert.match(r.output, /WORLD EVENT .* fired: QD raids/);
  assert.equal(state.sim.reveals["halden-ito"], 1);
  assert.match(world.read("codex.md")!, /halden-ito — layer 1/);
  assert.equal(state.sim.threads.find((t) => t.id === "my-kitchen")?.stage, 1);
});

test("renown tiers", () => {
  assert.equal(tierOf(0).name, "Nobody");
  assert.equal(tierOf(35).name, "Known");
  assert.equal(tierOf(300).name, "Legendary");
  assert.equal(tierOf(1300).name, "Legendary ++", "renown keeps going past the named tiers");
});

test("code mode: errors come back as text, infinite loops time out", async () => {
  const { world, state } = setup();
  const bad = await runCode(`send({type:"TALK", npc:"npcs/auntie-wen.md"})`, world, state);
  assert.match(bad.output, /not allowed in mode "creation"/);
  const loop = await runCode(`while(true){}`, world, state, 200);
  assert.equal(loop.ok, false);
  const move = await runCode(`move("locations/nowhere.md")`, world, state);
  assert.match(move.output, /write\(\) the location first/);
  const z = await runCode(`give("flask", 1); player.inventory[0].qty = 0; return player.inventory.length`, world, state);
  assert.equal(state.player.inventory.length, 0, z.output);
});

test("death and restore", async () => {
  const { world, state } = setup();
  state.mode = { kind: "explore" };
  await runCode(`damage(99, "a fall")`, world, state);
  assert.equal(state.mode.kind, "dead");
  const r = await runCode(`return restore()`, world, state);
  assert.equal(r.ok, true, r.output);
  assert.equal((state.mode as Mode).kind, "explore");
  assert.ok(state.player.debt > 0);
});

test("referee parsing", async () => {
  const { parseVerdict, verdictHint } = await import("../src/referee.js");
  const v = parseVerdict(
    { intent: { type: "choice", choice: "hack" }, stat: { type: "choice", choice: "tech" }, risk: { type: "score", score: 2.4 }, plausibility: { type: "refusal" }, dictating: { type: "noul", noul: 0.91 } },
    12,
  );
  assert.equal(v.suggestedDc, 12);
  assert.equal(v.plausibility, undefined);
  assert.match(verdictHint(v), /dictating outcomes/);
});

function fakeClient(script: Anthropic.ContentBlock[][]) {
  const requests: any[] = [];
  let i = 0;
  const client = {
    messages: {
      stream(params: any) {
        requests.push(structuredClone(params));
        const content = script[i++];
        const handlers: Array<(d: string) => void> = [];
        return {
          on(ev: string, fn: (d: string) => void) {
            if (ev === "text") handlers.push(fn);
            return this;
          },
          async finalMessage() {
            for (const b of content) if (b.type === "text") handlers.forEach((h) => h(b.text));
            return { content, stop_reason: content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn" };
          },
        };
      },
    },
  };
  return { client: client as unknown as Pick<Anthropic, "messages">, requests };
}

test("DM turn: director brief + referee in context, tool loop, narration", async () => {
  const { world, state } = setup();
  state.mode = { kind: "explore" }; // the referee runs in play, not during character creation
  const { client, requests } = fakeClient([
    [{ type: "tool_use", id: "t1", name: "run_code", input: { code: "player.name='Ash'; return 1" } } as any],
    [{ type: "text", text: "The sea breathes under the window, Ash.", citations: null } as any],
  ]);
  const dm = new DungeonMaster(world, state, client, async () => ({ intent: "talk", stat: "charm", risk: 1, plausibility: 3, dictating: 0, suggestedDc: 8, ms: 3 }));
  const out = await dm.turn("I'm Ash.", { onText: () => {} });
  assert.equal(out, "The sea breathes under the window, Ash.");
  assert.equal(requests[0].model, MODEL);
  const blocks = turnMsg(requests[0]).content as Array<{ text: string; cache_control?: unknown }>;
  assert.ok(blocks[0].cache_control, "scene context is cached across the turn's steps");
  const ctx = blocks.map((b) => b.text).join("");
  assert.match(ctx, /<director>[\s\S]*MYSTERY: not pulled/);
  assert.match(ctx, /<referee model="jev">/);
  assert.equal(requests[1].messages[2].content[0].is_error, false);
  assert.equal(state.sim.quiet, 1);
});

test("director: world keeps moving in long scenes; scene-length + ambition + repetition warnings", () => {
  const { state } = setup();
  state.mode = { kind: "explore" };
  const startMin = state.clock.minute;
  const filledBefore = state.sim.clocks.reduce((a, c) => a + c.filled, 0);
  for (let i = 0; i < 6; i++) afterTurn(state, 0, () => 0.1);
  assert.ok(state.clock.minute !== startMin, "time advances even if the DM never calls advance()");
  assert.ok(state.sim.clocks.reduce((a, c) => a + c.filled, 0) > filledBefore, "pulse moved clocks");
  assert.ok(state.sim.offscreen.length > 0);
  const brief = directorBrief(state);
  assert.match(brief, /SCENE RUNNING LONG|SCENE HAS RUN \d+ TURNS/);
  assert.doesNotMatch(brief, /MISSING: no 'path' thread/);
  state.sim.threads.push({ id: "ambition", title: "Run my own kitchen", kind: "path", status: "active", stage: 0, next: "trial shift at Wen's", beats: [], involves: [], known: true, lastTurn: 0 });
  assert.match(directorBrief(state), /THE PLAYER'S OWN GOALS[\s\S]*Run my own kitchen/);
  assert.deepEqual(repeatedPhrases(["the familiar has gone flat grey again", "and still the familiar has gone flat grey"]).includes("familiar has gone flat"), true);
});
