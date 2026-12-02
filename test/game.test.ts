import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type Anthropic from "@anthropic-ai/sdk";
import { MODEL } from "../src/config.js";
import { DungeonMaster } from "../src/dm.js";
import { transition, TransitionError, type Mode } from "../src/machine.js";
import { roll, runCode } from "../src/sandbox.js";
import { newGame } from "../src/state.js";
import { World, copyDir } from "../src/world.js";

const ROOT = path.resolve(import.meta.dirname, "..");
function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "saltgrave-"));
  copyDir(path.join(ROOT, "seed/world"), dir);
  return { world: new World(dir, path.join(ROOT, "lore")), state: newGame(), dir };
}

test("state machine: legal and illegal transitions", () => {
  let m: Mode = { kind: "creation" };
  assert.throws(() => transition(m, { type: "TALK", npc: "npcs/x.md" }), TransitionError);
  m = transition(m, { type: "BEGIN" });
  assert.equal(m.kind, "explore");
  m = transition(m, { type: "START_COMBAT", enemies: [{ name: "Drone", hp: 5, threat: 2 }, { name: "Eel", hp: 3, threat: 1 }] });
  assert.equal(m.kind, "combat");
  assert.throws(() => transition(m, { type: "TALK", npc: "npcs/x.md" }), TransitionError);
  m = transition(m, { type: "HIT_ENEMY", name: "eel", damage: 5 });
  assert.equal(m.kind === "combat" && m.enemies.length, 1);
  m = transition(m, { type: "HIT_ENEMY", name: "Drone", damage: 9 });
  assert.equal(m.kind, "explore", "last enemy down ends combat");
  m = transition(m, { type: "START_COMBAT", enemies: [{ name: "Mugger", hp: 8, threat: 2 }] });
  m = transition(m, { type: "DEFEAT", name: "mugger", how: "surrendered" });
  assert.equal(m.kind, "explore", "DEFEAT removes an enemy regardless of hp");
});

test("dice", () => {
  for (let i = 0; i < 200; i++) {
    const r = roll("2d6+1");
    assert.ok(r.total >= 3 && r.total <= 13);
  }
  assert.throws(() => roll("banana"));
});

test("world: grep spans world + lore, lore is read-only, no path escape", () => {
  const { world } = setup();
  assert.ok(world.grep("Mara").some((h) => h.file.startsWith("npcs/")));
  assert.ok(world.grep("TIDELINE").some((h) => h.file === "lore/secret/mystery.md"));
  assert.throws(() => world.write("lore/hack.md", "x"));
  assert.throws(() => world.write("../../etc/x.md", "x"));
  assert.equal(world.section("npcs/auntie-wen.md", "Wants")?.includes("Bao"), true);
});

test("code mode: DM code mutates state and world", async () => {
  const { world, state } = setup();
  const res = await runCode(
    `
    send({type:"BEGIN"});
    player.name = "Ash";
    give("rusty monoblade", 1, "cuts chains");
    write("locations/saltgrave/new-alley.md", "---\\ntype: location\\nname: New Alley\\n---\\n# New Alley\\nwet.");
    move("locations/saltgrave/new-alley.md");
    clue("self-message", "I left myself a warning");
    const c = check("tech", 12);
    return { hits: grep("New Alley").length, c: typeof c.success };
  `,
    world,
    state,
  );
  assert.equal(res.ok, true, res.output);
  assert.equal(state.player.name, "Ash");
  assert.equal(state.mode.kind, "explore");
  assert.equal(state.player.location, "locations/saltgrave/new-alley.md");
  assert.ok(state.player.clues["self-message"]);
  assert.match(world.read("clues.md")!, /self-message/);
});

test("code mode: errors come back as text, infinite loops time out", async () => {
  const { world, state } = setup();
  const bad = await runCode(`send({type:"TALK", npc:"npcs/x.md"})`, world, state);
  assert.equal(bad.ok, false);
  assert.match(bad.output, /not allowed in mode "creation"/);
  const loop = await runCode(`while(true){}`, world, state, 200);
  assert.equal(loop.ok, false);
  const move = await runCode(`move("locations/nowhere.md")`, world, state);
  assert.match(move.output, /write\(\) the location first/);
});

test("death and restore", async () => {
  const { world, state } = setup();
  state.mode = { kind: "explore" };
  await runCode(`damage(99, "Quiet Division round")`, world, state);
  assert.equal(state.mode.kind, "dead");
  const r = await runCode(`return restore()`, world, state);
  assert.equal(r.ok, true, r.output);
  assert.equal((state.mode as Mode).kind, "explore");
  assert.equal(state.player.hp, state.player.maxHp);
  assert.ok(state.player.debt > 0);
});

/** Scripted stand-in for client.messages.stream(). */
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
            return {
              content,
              stop_reason: content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn",
            };
          },
        };
      },
    },
  };
  return { client: client as unknown as Pick<Anthropic, "messages">, requests };
}

test("DM turn: tool loop runs code then returns narration", async () => {
  const { world, state } = setup();
  const { client, requests } = fakeClient([
    [{ type: "tool_use", id: "t1", name: "run_code", input: { code: "send({type:'BEGIN'}); player.name='Ash'; return read(player.location).length" } } as any],
    [{ type: "text", text: "Rain needles the skylight, Ash.", citations: null } as any],
  ]);
  const dm = new DungeonMaster(world, state, client, async () => null);
  let streamed = "";
  const out = await dm.turn("I'm Ash, a courier.", { onText: (d) => (streamed += d) });
  assert.equal(out, "Rain needles the skylight, Ash.");
  assert.equal(state.player.name, "Ash");
  assert.equal(state.recent.length, 1);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].model, MODEL);
  const toolResult = requests[1].messages[2].content[0];
  assert.equal(toolResult.type, "tool_result");
  assert.equal(toolResult.is_error, false);
  assert.match(requests[0].messages[0].content, /<player_action>/);
});

test("referee: typed answers parsed defensively, risk -> DC", async () => {
  const { parseVerdict, dcFor, verdictHint } = await import("../src/referee.js");
  const v = parseVerdict(
    {
      intent: { type: "choice", choice: "hack" },
      stat: { type: "choice", choice: "tech" },
      risk: { type: "score", score: 2.4 },
      plausibility: { type: "refusal" },
      dictating: { type: "noul", noul: 0.91 },
    },
    12,
  );
  assert.equal(v.intent, "hack");
  assert.equal(v.plausibility, undefined, "refusal = unanswered");
  assert.equal(v.suggestedDc, 12);
  assert.equal(dcFor(0), null);
  assert.equal(dcFor(4), 20);
  const hint = verdictHint(v);
  assert.match(hint, /check\("tech", 12\)/);
  assert.match(hint, /dictating outcomes/);
});

test("DM turn: referee hint reaches the model; referee failure is fail-open", async () => {
  const { world, state } = setup();
  state.mode = { kind: "explore" };
  const narration = [[{ type: "text", text: "The lock sparks.", citations: null } as any]];
  const a = fakeClient(narration);
  const judged: string[] = [];
  const dm = new DungeonMaster(world, state, a.client, async (action) => {
    judged.push(action);
    return { intent: "hack", stat: "tech", risk: 2, plausibility: 2, dictating: 0.1, suggestedDc: 12, ms: 5 };
  });
  await dm.turn("I hack the door", { onText: () => {} });
  assert.deepEqual(judged, ["I hack the door"]);
  assert.match(a.requests[0].messages[0].content, /<referee model="jev">[\s\S]*check\("tech", 12\)/);

  const b = fakeClient(narration);
  const dm2 = new DungeonMaster(world, state, b.client, async () => null);
  assert.equal(await dm2.turn("look around", { onText: () => {} }), "The lock sparks.");
  assert.doesNotMatch(b.requests[0].messages[0].content, /<referee/);
});

test("inventory: zero/negative qty items are dropped, give(0) is an error", async () => {
  const { world, state } = setup();
  const r = await runCode(`give("flask", 1); player.inventory[0].qty = 0; return player.inventory.length`, world, state);
  assert.equal(state.player.inventory.length, 0, r.output);
  const bad = await runCode(`give("flask", 0)`, world, state);
  assert.equal(bad.ok, false);
});
