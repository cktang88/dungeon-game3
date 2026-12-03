/**
 * Tracked attributes (src/attrs.ts + the attrs/attr_log tables): who holds,
 * wears, owes and feels what; where objects are. Written by the DM's code and
 * by the ledger (grounded in the narration), read back into every prompt.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type Anthropic from "@anthropic-ai/sdk";
import { normKey, resolveEntity, sceneAttrs, setAttribute } from "../src/attrs.js";
import { audit } from "../src/auditor.js";
import { presentNpcs } from "../src/continuity.js";
import { DungeonMaster } from "../src/dm.js";
import { openGame } from "../src/game.js";
import { syncPeople } from "../src/people.js";
import type { RefereeScene } from "../src/referee.js";
import { runCode } from "../src/sandbox.js";
/** This turn's request message (the one carrying the scene context), whatever history precedes it. */
const turnMsg = (req: any) => req.messages.find((m: any) => m.role === "user" && Array.isArray(m.content) && m.content.some((b: any) => typeof b.text === "string" && b.text.startsWith("<mode>")));

const CLINIC = "locations/saltgrave/ninefold-clinic.md";
const KITCHEN = "locations/saltgrave/auntie-wen-kitchen.md";

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "saltgrave-attrs-"));
  const g = openGame(dir, true);
  g.state.mode = { kind: "explore" };
  g.state.player.name = "Ines Vale";
  g.state.player.location = CLINIC;
  g.state.turn = 4;
  syncPeople(g.state, g.world);
  return g;
}
const run = (g: ReturnType<typeof setup>, code: string) => runCode(code, g.world, g.state, 3000);
const say = (t: string) => [{ type: "text", text: t, citations: null } as any];
const code = (c: string) => [{ type: "tool_use", id: "t1", name: "run_code", input: { code: c } } as any];
function fakeClient(script: Array<Anthropic.ContentBlock[] | (() => never)>) {
  const requests: any[] = [];
  let i = 0;
  const client = {
    messages: {
      stream(params: any) {
        requests.push(structuredClone(params));
        const s = script[i++];
        if (typeof s === "function") s();
        const content = (s as Anthropic.ContentBlock[] | undefined) ?? say("…");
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
const auditReply = (o: unknown) => ({ messages: { create: async () => ({ content: [{ type: "text", text: JSON.stringify(o) }] }) } }) as unknown as Pick<Anthropic, "messages">;

test("store: set, read, unchanged is a no-op, null clears, every change is logged with its turn and source", () => {
  const g = setup();
  assert.equal(g.world.setAttr("npcs/odette-pell.md", "holding", "the clinic tablet", 2, "ledger"), true);
  assert.equal(g.world.setAttr("npcs/odette-pell.md", "holding", "the clinic tablet", 3, "ledger"), false);
  assert.deepEqual(g.world.getAttrs("npcs/odette-pell.md"), [{ key: "holding", value: "the clinic tablet", turn: 2, source: "ledger" }]);
  g.world.setAttr("npcs/odette-pell.md", "holding", null, 5, "dm");
  assert.deepEqual(g.world.getAttrs("npcs/odette-pell.md"), []);
  assert.deepEqual(g.world.attrHistory("npcs/odette-pell.md").map((h) => [h.old, h.new, h.turn, h.source]), [["the clinic tablet", null, 5, "dm"], [null, "the clinic tablet", 2, "ledger"]]);
});

test("keys: synonyms collapse to one canonical key; others become snake_case", () => {
  assert.equal(normKey("Carrying"), "holding");
  assert.equal(normKey("in her hands"), "holding");
  assert.equal(normKey("clothes"), "wearing");
  assert.equal(normKey("Wounds"), "injury");
  assert.equal(normKey("mood"), "attitude_to_player");
  assert.equal(normKey("whereabouts"), "location");
  assert.equal(normKey("Favourite Song"), "favourite_song");
});

test("entities: the player, a person by name, first name, descriptor or path, a place by name, an object; never a guess", () => {
  const g = setup();
  const r = (t: string) => resolveEntity(g.world, g.state, t);
  assert.equal(r("player"), "player");
  assert.equal(r("Ines Vale"), "player");
  assert.equal(r("Odette Pell"), "npcs/odette-pell.md");
  assert.equal(r("Odette"), "npcs/odette-pell.md");
  assert.equal(r("the night carer"), "npcs/odette-pell.md");
  assert.equal(r("npcs/auntie-wen.md"), "npcs/auntie-wen.md");
  assert.equal(r("Auntie Wen's Kitchen"), KITCHEN);
  assert.equal(r("obj:Net Bag"), "obj:net-bag");
  assert.equal(r("here"), CLINIC);
  assert.equal(r("some guy"), null);
  assert.equal(r("npcs/nobody.md"), null);
});

test("entities: bare slugs the DM's code writes ('auntie-wen', 'odette', 'dov') resolve; unknown slugs don't", () => {
  const g = setup();
  const r = (t: string) => resolveEntity(g.world, g.state, t);
  assert.equal(r("auntie-wen"), "npcs/auntie-wen.md");
  assert.equal(r("odette-pell"), "npcs/odette-pell.md");
  assert.equal(r("odette"), "npcs/odette-pell.md");
  g.state.player.location = KITCHEN;
  assert.match(g.world.read(KITCHEN) ?? "", /Dov/, "Dov is named in Wen's location file");
  assert.equal(r("dov"), "person:dov");
  assert.equal(r("marisol-hem"), null, "nobody by that name here: never a guess");
});

test("an NPC's tracked location IS their document's location: presence follows it", () => {
  const g = setup();
  setAttribute(g.world, g.state, "Odette Pell", "location", "Auntie Wen's Kitchen", "dm");
  assert.match(g.world.read("npcs/odette-pell.md")!, /^location: locations\/saltgrave\/auntie-wen-kitchen\.md$/m);
  assert.doesNotMatch(presentNpcs(g.world, CLINIC).join(" "), /Odette/);
  assert.match(presentNpcs(g.world, KITCHEN).join(" "), /Odette/);
  assert.equal(g.state.sim.people!["npcs/odette-pell.md"].location, KITCHEN);
});

test("objects: their location is a place (the spot kept as detail), so the scene can list what's lying here", () => {
  const g = setup();
  g.state.player.location = KITCHEN;
  setAttribute(g.world, g.state, "obj:net bag", "location", "Wen's counter", "ledger");
  setAttribute(g.world, g.state, "obj:net bag", "owner", "player", "ledger");
  assert.deepEqual(Object.fromEntries(g.world.getAttrs("obj:net-bag").map((a) => [a.key, a.value])), { location: KITCHEN, owner: "player", spot: "Wen's counter" });
  assert.match(sceneAttrs(g.world, g.state), /obj:net-bag: location=locations\/saltgrave\/auntie-wen-kitchen\.md \(T4\); owner=player \(T4\); spot=Wen's counter/);
  g.state.player.location = CLINIC;
  assert.doesNotMatch(sceneAttrs(g.world, g.state), /net-bag/, "only what's in the scene");
});

test("scene: the player, this place and the people here with their attributes; old moment-to-moment ones read as possibly stale", () => {
  const g = setup();
  setAttribute(g.world, g.state, "Odette", "holding", "the clinic tablet", "ledger");
  setAttribute(g.world, g.state, "player", "injury", "grazed palms", "ledger");
  setAttribute(g.world, g.state, "here", "state", "lights dimmed for the night", "dm");
  setAttribute(g.world, g.state, "Auntie Wen", "holding", "her cleaver", "ledger");
  g.state.turn = 9;
  const t = sceneAttrs(g.world, g.state);
  assert.match(t, /Ines Vale \(player\): injury=grazed palms \(T4\)/);
  assert.match(t, /this place \(locations\/saltgrave\/ninefold-clinic\.md\): state=lights dimmed/);
  assert.match(t, /Odette Pell \("the night carer"\): holding=the clinic tablet \(since T4; may be stale\)/);
  assert.doesNotMatch(t, /cleaver/, "Wen isn't here");
});

test("DM API: attr() and attrs(); the player moves with move(), not attr()", async () => {
  const g = setup();
  assert.equal((await run(g, "return attr('Odette', 'wearing', 'a grey cardigan')")).output.includes("npcs/odette-pell.md.wearing set"), true);
  assert.match((await run(g, "return attrs('the night carer')")).output, /grey cardigan \(T4\)/);
  assert.match((await run(g, "return attrs('Odette', true)")).output, /"new": "a grey cardigan"|"new":"a grey cardigan"/);
  const bad = await run(g, "return attr('player', 'location', 'the moon')");
  assert.equal(bad.ok, true, "not an error worth a retry: nothing is recorded and the DM is told why");
  assert.match(bad.output, /only through move\(\); nothing recorded/);
  assert.equal(resolveEntity(g.world, g.state, "npcs/auntie-wen"), "npcs/auntie-wen.md");
  assert.equal(resolveEntity(g.world, g.state, "Ines Vale (player)"), "player");
  assert.equal(resolveEntity(g.world, g.state, "'Odette Pell'"), "npcs/odette-pell.md");
  assert.equal(resolveEntity(g.world, g.state, "Odette Pell (the night carer)"), "npcs/odette-pell.md");
  assert.equal((await run(g, "attr('a random bloke', 'holding', 'x'); return 1")).ok, false);
});

test("ledger: records attributes the narration shows; refuses ones it doesn't; clears stale ones; can't place unknowns", async () => {
  const g = setup();
  const narration = "The night carer turns the clinic tablet face-down on her knee and pulls her grey cardigan tighter. Your palms sting where the grit bit in.";
  const logs = await audit(
    auditReply({
      attrs: [
        { who: "Odette Pell", key: "holding", value: "the clinic tablet, face-down" },
        { who: "Odette Pell", key: "wearing", value: "grey cardigan" },
        { who: "player", key: "injury", value: "grit-stung palms" },
        { who: "Odette Pell", key: "attitude_to_player", value: "guarded" },
        { who: "Odette Pell", key: "owes", value: "two hundred cycles of compensation" },
        { who: "a shadowy figure", key: "holding", value: "tablet" },
      ],
    }),
    g.world,
    g.state,
    { player: "As you promised, pay me my compensation.", narration, codeLog: "" },
  );
  const odette = Object.fromEntries(g.world.getAttrs("npcs/odette-pell.md").map((a) => [a.key, a.value]));
  assert.deepEqual(odette, { attitude_to_player: "guarded", holding: "the clinic tablet, face-down", wearing: "grey cardigan" });
  assert.equal(g.world.getAttrs("player")[0].value, "grit-stung palms");
  assert.ok(logs.some((l) => /not tracked, not in the narration[^\n]*owes/.test(l)), "the player's claim never becomes a debt");
  assert.ok(logs.some((l) => /couldn't place "a shadowy figure"/.test(l)));
  await audit(auditReply({ attrs: [{ who: "Odette", key: "holding", value: null }] }), g.world, g.state, { player: "x", narration: "She sets the tablet aside.", codeLog: "" });
  assert.equal(g.world.getAttrs("npcs/odette-pell.md").some((a) => a.key === "holding"), false);
});

test("live turn: <tracked> reaches the DM, Jev before the turn, and Jev after it", async () => {
  const g = setup();
  setAttribute(g.world, g.state, "Odette", "holding", "the clinic tablet", "ledger");
  const scenes: RefereeScene[] = [];
  const postScenes: any[] = [];
  const f = fakeClient([say("She waits.")]);
  const dm = new DungeonMaster(g.world, g.state, f.client, async (_a, s) => (scenes.push(s), null), null, false, async (_t, s) => (postScenes.push(s), null));
  await dm.turn("I look at what she's holding.", { onText: () => {} });
  await dm.flush();
  const ctx = (turnMsg(f.requests[0]).content as Array<{ text: string }>).map((b) => b.text).join("\n");
  assert.match(ctx, /<tracked[^>]*>\n[\s\S]*Odette Pell \("the night carer"\): holding=the clinic tablet/);
  assert.match(scenes[0].tracked ?? "", /holding=the clinic tablet/);
  assert.match(postScenes[0].tracked ?? "", /holding=the clinic tablet/);
});

test("a failed turn rolls its attribute changes back with everything else", async () => {
  const g = setup();
  const boom = () => {
    throw Object.assign(new Error("bad request"), { status: 400 });
  };
  const f = fakeClient([code("attr('Odette', 'holding', 'a scalpel'); return 1"), boom, boom, boom]);
  const dm = new DungeonMaster(g.world, g.state, f.client, async () => null, null, false);
  await assert.rejects(dm.turn("I grab her wrist.", { onText: () => {} }));
  assert.deepEqual(g.world.getAttrs("npcs/odette-pell.md"), []);
});

test("named extras without a document (Dov in Wen's location file) are tracked at the place they appear; strangers aren't guessed", () => {
  const g = setup();
  g.state.player.location = KITCHEN;
  assert.equal(resolveEntity(g.world, g.state, "Dov"), "person:dov");
  assert.equal(resolveEntity(g.world, g.state, "Zebedee"), null, "not on the page here");
  setAttribute(g.world, g.state, "Dov", "holding", "his tongs", "ledger");
  assert.match(sceneAttrs(g.world, g.state), /person:dov: holding=his tongs \(T4\); location=locations\/saltgrave\/auntie-wen-kitchen\.md/);
  g.state.player.location = CLINIC;
  assert.doesNotMatch(sceneAttrs(g.world, g.state), /dov/);
});

test("send() also takes the event type as a string (a common slip that used to cost a retry)", async () => {
  const g = setup();
  const r = await run(g, "send('TALK', {npc: 'npcs/odette-pell.md'}); return 1");
  assert.equal(r.ok, true, r.output);
  assert.equal(g.state.mode.kind, "dialogue");
});
