/**
 * People: names the player hasn't heard, one person per document, who has met
 * whom. The engine enforces these regardless of what the model writes.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type Anthropic from "@anthropic-ai/sdk";
import { whereLine } from "../src/continuity.js";
import { DungeonMaster } from "../src/dm.js";
import { openGame } from "../src/game.js";
import { NameGate, afterNarration, descriptorOf, gateNames, inventedNames, nameForms, sameAs, syncPeople, tagCanonPerson, type Person } from "../src/people.js";
import { repairState } from "../src/state.js";
import { runCode } from "../src/sandbox.js";

const CLINIC = "locations/saltgrave/ninefold-clinic.md";
const KITCHEN = "locations/saltgrave/auntie-wen-kitchen.md";

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "saltgrave-people-"));
  const g = openGame(dir, true);
  g.state.mode = { kind: "explore" };
  g.state.player.name = "Ines Vale";
  g.state.player.location = CLINIC;
  syncPeople(g.state, g.world);
  return g;
}
const run = (g: ReturnType<typeof setup>, code: string) => runCode(code, g.world, g.state, 3000);
const say = (t: string) => [{ type: "text", text: t, citations: null } as any];
const code = (c: string) => [{ type: "tool_use", id: "t1", name: "run_code", input: { code: c } } as any];
function fakeClient(script: Anthropic.ContentBlock[][]) {
  let i = 0;
  const client = {
    messages: {
      stream() {
        const content = script[i++] ?? say("…");
        const handlers: Array<(d: string) => void> = [];
        return {
          on(ev: string, fn: (d: string) => void) {
            if (ev === "text") handlers.push(fn);
            return this;
          },
          async finalMessage() {
            // stream in small, awkward chunks: names get split mid-word
            for (const b of content) if (b.type === "text") for (let k = 0; k < b.text.length; k += 4) handlers.forEach((h) => h(b.text.slice(k, k + 4)));
            return { content, stop_reason: content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn" };
          },
        };
      },
    },
  };
  return client as unknown as Pick<Anthropic, "messages">;
}
const person = (name: string, descriptor: string, extra: Partial<Person> = {}): Person => ({ id: `npcs/${name.toLowerCase().replace(/\W+/g, "-")}.md`, name, descriptor, known: false, met: false, ...extra });

test("registry: seed NPCs come with descriptors; backstory people are known and have met the player, strangers aren't", () => {
  const g = setup();
  const reg = g.state.sim.people!;
  const odette = reg["npcs/odette-pell.md"];
  assert.equal(odette.descriptor, "the night carer");
  assert.equal(odette.known, false);
  assert.equal(odette.met, false);
  const wen = reg["npcs/auntie-wen.md"];
  assert.equal(wen.known, true);
  assert.equal(wen.met, true);
  assert.match(wen.knowsPlayer ?? "", /regular customer[\s\S]*never employed/);
  assert.equal(reg["npcs/anselm-kray.md"].descriptor, "the clinic director");
});

test("name forms: full, bare, honorific + surname, each part; longest first", () => {
  assert.deepEqual(nameForms("Dr. Anselm Kray"), ["Dr. Anselm Kray", "Anselm Kray", "Dr. Kray", "Anselm", "Kray"]);
  assert.deepEqual(nameForms("Auntie Wen"), ["Auntie Wen", "Wen"]);
});

test("descriptor: from the document's field, its role, or a short first clause; never a sentence", () => {
  assert.equal(descriptorOf("---\nname: X\ndescriptor: the woman with the cleaver\n---\n# X"), "the woman with the cleaver");
  assert.equal(descriptorOf("---\nname: X\nrole: Line cook\n---\n# X"), "the line cook");
  assert.equal(descriptorOf("---\nname: X\n---\n# X\nPawnbroker. Sixty, round."), "the pawnbroker");
  assert.equal(descriptorOf("---\nname: X\n---\n# X\nOwns the Hollis laundry and runs the Yard."), "the stranger");
});

test("gate: an unheard name becomes the descriptor outside dialogue; capitals at sentence start; possessives survive", () => {
  const p = [person("Odette Pell", "the night carer")];
  assert.equal(gateNames("Odette Pell sets the tablet down. You watch Odette's hands.", p).text, "The night carer sets the tablet down. You watch the night carer's hands.");
  assert.equal(gateNames("Dr. Kray smiles at you.", [person("Dr. Anselm Kray", "the clinic director")]).text, "The clinic director smiles at you.");
});

test("gate: a name said aloud teaches it, and from then on it passes; names in someone else's speech teach it too", () => {
  const p = [person("Odette Pell", "the night carer")];
  const r = gateNames('The woman looks up. "Odette," she says. "Night shift." Odette pulls her cardigan tighter.', p);
  assert.equal(r.text, 'The woman looks up. "Odette," she says. "Night shift." Odette pulls her cardigan tighter.');
  assert.deepEqual(r.learned, ["npcs/odette-pell.md"]);
  const before = gateNames('Odette nods. "Ask Odette," Kray says.', p);
  assert.equal(before.text, 'The night carer nods. "Ask Odette," Kray says.', "the name used BEFORE it was said is still replaced");
});

test("gate: streaming in tiny chunks gives the same text as the whole, even when a name is split mid-word or across words", () => {
  const p = [person("Odette Pell", "the night carer"), person("Dr. Anselm Kray", "the clinic director")];
  const text = 'Odette Pell glances at Dr. Kray. "I\'m Odette," she says. Odette Pell waits; Kray doesn\'t.';
  const whole = gateNames(text, p).text;
  for (const size of [1, 2, 3, 5, 7]) {
    let out = "";
    const g = new NameGate(p, (s) => (out += s));
    g.beginStep();
    for (let i = 0; i < text.length; i += size) g.push(text.slice(i, i + size));
    g.flush();
    assert.equal(out, whole, `chunk size ${size}`);
  }
  assert.equal(whole, 'The night carer glances at the clinic director. "I\'m Odette," she says. Odette Pell waits; the clinic director doesn\'t.');
});

test("gate: words that merely contain a name, and lowercase words, are untouched", () => {
  const p = [person("Mara Bell", "the fixer")];
  assert.equal(gateNames("The bell over the door rings; Marathon runners pass. Mara waves.", p).text, "The bell over the door rings; Marathon runners pass. The fixer waves.");
});

test("live turn: the narrator's slip is replaced in what streams AND in what's remembered; the introduction teaches the name", async () => {
  const g = setup();
  const shown: string[] = [];
  const client = fakeClient([say("Odette Pell sets the tablet face-down on her knee."), say('"I\'m Odette," she says. "You can go whenever you like." Odette stands.'), say("Odette walks you to the door.")]);
  const dm = new DungeonMaster(g.world, g.state, client, async () => null, null, false);
  const h = { onText: (d: string) => shown.push(d), onReset: () => (shown.length = 0) };
  const t1 = await dm.turn("I sit up.", h);
  assert.equal(t1, "The night carer sets the tablet face-down on her knee.");
  assert.equal(shown.join(""), t1, "the player never sees the name");
  assert.equal(g.state.recent.at(-1)!.dm, t1, "the DM's memory holds the gated text");
  assert.equal(g.state.sim.people!["npcs/odette-pell.md"].met, true, "she was on the page, here: they've met");
  shown.length = 0;
  const t2 = await dm.turn("I ask her name.", h);
  assert.match(t2, /Odette stands\.$/);
  assert.equal(g.state.sim.people!["npcs/odette-pell.md"].known, true);
  assert.equal(await dm.turn("I thank her.", h), "Odette walks you to the door.");
});

test("live turn: a person the DM creates mid-turn is gated from the next step on", async () => {
  const g = setup();
  const client = fakeClient([
    code("write('npcs/teodor-lusk.md', '---\\ntype: npc\\nname: Teodor Lusk\\ndescriptor: the broad linesman\\nlocation: locations/saltgrave/ninefold-clinic.md\\n---\\n# Teodor Lusk\\nLinesman.'); return 1"),
    say("Teodor Lusk shoulders through the door."),
  ]);
  const dm = new DungeonMaster(g.world, g.state, client, async () => null, null, false);
  assert.equal(await dm.turn("I wait.", { onText: () => {} }), "The broad linesman shoulders through the door.");
});

test("WHERE: each person here with exactly what the player knows of them", () => {
  const g = setup();
  const w = whereLine(g.state, g.world);
  assert.match(w, /"the night carer" \(real name Odette Pell, NOT KNOWN to the player/);
  assert.match(w, /odette-pell\.md; has never met the player/);
  assert.match(w, /nobody "remembers" the player from before unless it says so/);
  g.state.player.location = KITCHEN;
  assert.match(whereLine(g.state, g.world), /Auntie Wen \[npcs\/auntie-wen\.md; knows the player: a regular customer/);
});

test("met: someone on the page at the player's location has met them, with the turn; someone elsewhere hasn't", () => {
  const g = setup();
  g.state.turn = 3;
  afterNarration(g.state, "The night carer hands you water. Somewhere, Bettina Kroll swears at a transformer.", [], "I drink.");
  assert.equal(g.state.sim.people!["npcs/odette-pell.md"].met, true);
  assert.equal(g.state.sim.people!["npcs/odette-pell.md"].metTurn, 3);
  assert.equal(g.state.sim.people!["npcs/bettina-kroll.md"].met, false, "not at the player's location");
  afterNarration(g.state, "", [], "I ask for Bettina Kroll.");
  assert.equal(g.state.sim.people!["npcs/bettina-kroll.md"].known, true, "the player said the name themselves");
});

test("one person, one document: a nameless or same-named second document for an existing person is refused", async () => {
  const g = setup();
  const dupAnon = await run(g, "write('npcs/the-carer.md', '---\\ntype: npc\\nname: the carer\\ndescriptor: the carer in the grey cardigan\\nlocation: locations/saltgrave/ninefold-clinic.md\\n---\\n# the carer'); return 1");
  assert.equal(dupAnon.ok, false);
  assert.match(dupAnon.output, /looks like npcs\/odette-pell\.md \(Odette Pell, "the night carer"\)/);
  const dupName = await run(g, "write('npcs/odette.md', '---\\ntype: npc\\nname: Odette Pell\\nlocation: locations/saltgrave/lamplight.md\\n---\\n# Odette Pell'); return 1");
  assert.equal(dupName.ok, false);
  const distinct = await run(g, "write('npcs/second-carer.md', '---\\ntype: npc\\nname: the day carer\\ndescriptor: the day carer\\ndistinct_from: npcs/odette-pell.md\\nlocation: locations/saltgrave/ninefold-clinic.md\\n---\\n# the day carer'); return 1");
  assert.equal(distinct.ok, true, distinct.output);
  const stranger = await run(g, "write('npcs/rafe-imanova.md', '---\\ntype: npc\\nname: Rafe Imanova\\ndescriptor: the drunk in the blue coat\\nlocation: locations/saltgrave/kettle-street.md\\n---\\n# Rafe'); return 1");
  assert.equal(stranger.ok, true, "a new named person is fine");
  assert.equal((await run(g, "write('npcs/odette-pell.md', read('npcs/odette-pell.md') + '\\n- saw the player leave'); return 1")).ok, true, "rewriting their own document is fine");
  assert.equal(sameAs(g.state, g.world, "npcs/new.md", "---\nname: A tired woman\nlocation: locations/saltgrave/lamplight.md\n---"), null, "an anonymous stranger elsewhere matches nobody");
});

test("canon: a line about 'an unnamed night carer' is tied to the documented person; fact() does it too", async () => {
  const g = setup();
  assert.equal(tagCanonPerson(g.state, "An unnamed night carer told Ines she was free to leave."), "[= Odette Pell] An unnamed night carer told Ines she was free to leave.");
  assert.equal(tagCanonPerson(g.state, "Odette told Ines she was free to leave."), "Odette told Ines she was free to leave.");
  assert.equal((await run(g, "fact('A nameless carer gave Ines water at midnight.'); return 1")).ok, true);
  assert.match(g.state.sim.canon!.at(-1)!.fact, /^\[= Odette Pell\]/);
});

test("invented names: a full name the narrator gives a stranger is caught; places, dialogue and sentence words aren't", () => {
  const g = setup();
  assert.deepEqual(inventedNames("Your fist catches Teodor Lusk on the cheekbone.", g.state, g.world), ["Teodor Lusk"]);
  assert.deepEqual(inventedNames('You walk down Kettle Street. "I\'m Teodor Lusk," he says. Then Wen nods.', g.state, g.world), []);
  assert.deepEqual(inventedNames("Auntie Wen ladles broth; Odette Pell waits outside.", g.state, g.world), [], "documented people are known to the world");
});

test("live turn: a stranger named in narration becomes a correction for the next turn", async () => {
  const g = setup();
  const dm = new DungeonMaster(g.world, g.state, fakeClient([say("Your fist catches Teodor Lusk on the cheekbone.")]), async () => null, null, false);
  await dm.turn("I look at the nearest stranger.", { onText: () => {} });
  assert.match(g.state.sim.correction ?? "", /named "Teodor Lusk" outside dialogue/);
});

test("renaming a document makes its new name unheard again; repair keeps a sane registry", () => {
  const g = setup();
  g.state.sim.people!["npcs/odette-pell.md"].known = true;
  g.world.write("npcs/odette-pell.md", g.world.read("npcs/odette-pell.md")!.replace("name: Odette Pell", "name: Odette Marchetti"));
  syncPeople(g.state, g.world);
  assert.equal(g.state.sim.people!["npcs/odette-pell.md"].known, false);
  (g.state.sim as any).people = { "npcs/x.md": { name: "X", known: "yes" }, "npcs/y.md": 7 };
  repairState(g.state, { location: CLINIC });
  assert.deepEqual(g.state.sim.people, { "npcs/x.md": { id: "npcs/x.md", name: "X", descriptor: "the stranger", known: false, met: false } });
});

test("gate: a name read off a lens tag or badge is learned there, and passes from then on", () => {
  const p = [person("Odette Pell", "the night carer")];
  const r = gateNames("Your lens tags her: Odette Pell, night carer. Odette sighs.", p);
  assert.equal(r.text, "Your lens tags her: Odette Pell, night carer. Odette sighs.");
  assert.deepEqual(r.learned, ["npcs/odette-pell.md"]);
});

test("gate (round 5 bugs): no doubled descriptor, place names untouched, 'someone named X' teaches it, the player's old words count", () => {
  const p = [person("Odette Pell", "the night carer"), person("Maeve Hollis", "the laundry owner")];
  assert.equal(gateNames("You told Odette, the night carer, about Tobi.", p).text, "You told the night carer about Tobi.");
  assert.equal(gateNames("You told the night carer, Odette, about Tobi.", p).text, "You told the night carer about Tobi.");
  assert.equal(gateNames("Past the Hollis Yard gate, Hollis herself waits.", p).text, "Past the Hollis Yard gate, the laundry owner herself waits.");
  const named = gateNames("He calls down the stairwell for someone named Odette. Odette doesn't answer.", p);
  assert.equal(named.text, "He calls down the stairwell for someone named Odette. Odette doesn't answer.");
  const g = setup();
  g.state.player.background = "Big sister to Tobi Vale.";
  g.world.write("npcs/tobi-vale.md", "---\ntype: npc\nname: Tobi Vale\ndescriptor: the younger brother\n---\n# Tobi Vale");
  assert.equal(syncPeople(g.state, g.world)["npcs/tobi-vale.md"].known, true, "the player's own backstory names him");
});

test("gate: the appositive echo is dropped even when the descriptor streamed in an earlier chunk", () => {
  const p = [person("Odette Pell", "the night carer")];
  const text = "You told the night carer, Odette Pell, that Tobi owes forty.";
  for (const size of [1, 3, 8, 17, 18, 20]) {
    let out = "";
    const g = new NameGate(p, (s) => (out += s));
    g.beginStep();
    for (let i = 0; i < text.length; i += size) g.push(text.slice(i, i + size));
    g.flush();
    assert.equal(out, "You told the night carer that Tobi owes forty.", `chunk ${size}`);
  }
});

test("the clinic voice and Wen's husband are people too: gated until named aloud", () => {
  const g = setup();
  const reg = g.state.sim.people!;
  assert.equal(reg["npcs/nine.md"].known, false);
  assert.equal(gateNames("NINE answers from the wall.", Object.values(reg)).text, "The clinic's voice answers from the wall.");
  assert.equal(gateNames("Nine minutes pass.", Object.values(reg)).text, "Nine minutes pass.", "the number is not the Mind");
  g.state.player.location = KITCHEN;
  assert.equal(gateNames("Behind the curtain, Bao hums.", Object.values(reg)).text, "Behind the curtain, the quiet old man hums.");
});

test("WHERE pins the place's address and exits", () => {
  const g = setup();
  g.state.player.location = KITCHEN;
  const w = whereLine(g.state, g.world);
  assert.match(w, /Auntie Wen's Kitchen \(locations\/saltgrave\/auntie-wen-kitchen\.md\), on Kettle Street, across the street from the Bright Bowl \(fixed: never move it\)/);
  assert.match(w, /Exits: Kettle Street\./);
});

test("gate: no 'descriptor, descriptor' echo in either order, however the stream is chunked", () => {
  const people = [
    { id: "npcs/odette-pell.md", name: "Odette Pell", descriptor: "the night carer", known: false, met: false, knowsPlayer: false, location: "x" },
    { id: "npcs/dov.md", name: "Dov Arkin", descriptor: "the cook", known: false, met: false, knowsPlayer: false, location: "x" },
  ] as unknown as Person[];
  const cases: Array<[string, string]> = [
    ["The first person you spoke to was Odette Pell, the night carer, in Recovery Room 4.", "The first person you spoke to was the night carer in Recovery Room 4."],
    ["It was Odette, the night carer. She told you.", "It was the night carer. She told you."],
    ["You met the night carer, Odette Pell, by the door.", "You met the night carer by the door."],
    ["Odette Pell — the night carer — told you.", "The night carer told you."],
    ["The cook, Dov, slides a board over. Dov Arkin, the cook, nods.", "The cook slides a board over. The cook nods."],
    ["The night carer smiles. The cook laughs. The night carer leaves.", "The night carer smiles. The cook laughs. The night carer leaves."],
  ];
  for (const [input, want] of cases)
    for (const size of [1, 2, 3, 5, 7, 11, 1000]) {
      let out = "";
      const g = new NameGate(people, (s) => (out += s));
      g.beginStep();
      for (let i = 0; i < input.length; i += size) g.push(input.slice(i, i + size));
      g.flush();
      assert.equal(out, want, `chunk ${size}: ${input}`);
    }
});

test("descriptor from a document without front matter: the 'descriptor:' line, cut to a short phrase (not 'the descriptor')", () => {
  const raw = "# Lobby sweeper (knit cap)\n\ndescriptor: a woman in a faded knit cap sweeping resin dust off the bottom step of the Wickham Stack lobby. Name not yet given.\n\nLocation: lobby";
  assert.equal(descriptorOf(raw), "a woman in a faded knit cap");
  assert.notEqual(descriptorOf("# X\n\nLocation: the lobby\nKnows: things"), "the location");
});

test("the name gate leaves names inside codes alone ('NINE-FOUR' is a code, not the clinic's voice)", () => {
  let out = "";
  const g = new NameGate([{ id: "npcs/nine.md", name: "NINE", descriptor: "the clinic's voice", known: false, met: false } as any], (t) => (out += t));
  g.push("The card reads HOLD FOR COLLECTION, NINE-FOUR. The wall glows and NINE speaks.");
  g.flush();
  assert.match(out, /NINE-FOUR/);
  assert.match(out, /glows and the clinic's voice speaks/);
});

test("a hidden name at a sentence start after closing speech is capitalised", () => {
  const g = setup();
  g.world.write("npcs/odette-pell.md", `---\ntype: npc\nname: Odette Pell\nlocation: ${CLINIC}\ndescriptor: the night carer\n---\n# Odette Pell\n`);
  const people = Object.values(syncPeople(g.state, g.world));
  let shown = "";
  const gate = new NameGate(people, (o) => (shown += o));
  gate.beginStep();
  gate.push('"That isn\'t in what I can read," NINE says.\n\nOdette doesn\'t turn around. "Fine." Odette sighs.');
  gate.flush();
  assert.match(shown, /\n\nThe night carer doesn't turn around/);
  assert.match(shown, /"Fine\." The night carer sighs/);
});

test("gate: a name used as a noun modifier after an article reads as a possessive, never 'the the'", () => {
  const p = [person("Jessa Wynn", "the laundry owner")];
  assert.equal(gateNames("The run ends in a lane behind the Wynn laundry.", p).text, "The run ends in a lane behind the laundry owner's laundry.");
  assert.equal(gateNames("You find the Wynn woman at the counter.", p).text.includes("the the"), false);
});
