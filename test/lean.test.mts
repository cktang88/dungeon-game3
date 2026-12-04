/**
 * The default DM prompt (lean): a short system brief, the conversation as history,
 * and a small <state> block with only what the model can't read in the story.
 * (The rest of the suite pins DM_PROMPT=full, which keeps the full scene dump.)
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
delete process.env.DM_PROMPT;
delete process.env.DM_CONTEXT;
const { DungeonMaster } = await import("../src/dm.js");
const { openGame } = await import("../src/game.js");
const { SYSTEM_PROMPT_LEAN } = await import("../src/prompt-lean.js");
const { SYSTEM_PROMPT } = await import("../src/prompt.js");

function fakeClient() {
  const requests: any[] = [];
  let i = 0;
  const client = {
    messages: {
      stream(params: any) {
        requests.push(structuredClone(params));
        const text = `Narration ${++i}.`;
        const handlers: Array<(d: string) => void> = [];
        return {
          on(ev: string, fn: (d: string) => void) {
            if (ev === "text") handlers.push(fn);
            return this;
          },
          async finalMessage() {
            handlers.forEach((h) => h(text));
            return { content: [{ type: "text", text }], stop_reason: "end_turn" };
          },
        };
      },
    },
  };
  return { client: client as any, requests };
}
const text = (m: any) => (Array.isArray(m.content) ? m.content.map((b: any) => b.text ?? "").join("\n") : String(m.content));

test("lean is the default: short system brief, <state> block, the conversation as history", async () => {
  const g = openGame(fs.mkdtempSync(path.join(os.tmpdir(), "lean-")), true);
  g.state.mode = { kind: "explore" };
  g.state.player.name = "Ines Vale";
  g.state.player.credits = 37;
  g.state.player.inventory.push({ name: "stall apron", qty: 1 });
  const f = fakeClient();
  const dm = new DungeonMaster(g.world, g.state, f.client, async () => null, null, false);
  await dm.turn("I tell Wen my brother Tobi owes a bookie forty cycles.", { onText: () => {} });
  await dm.turn("I ask Wen for work.", { onText: () => {} });
  const req = f.requests.at(-1);
  assert.equal(req.system[0].text, SYSTEM_PROMPT_LEAN);
  assert.ok(SYSTEM_PROMPT_LEAN.length < SYSTEM_PROMPT.length / 3, "the brief is a fraction of the full prompt");
  const all = req.messages.map(text).join("\n");
  assert.match(all, /Tobi owes a bookie forty cycles/, "earlier turns ride along verbatim");
  assert.match(all, /Narration 1\./, "and so does the narration");
  const now = text(req.messages.at(-1));
  assert.match(now, /<state turn="1">[\s\S]*TIME: Day[\s\S]*cycles 37[\s\S]*carrying: stall apron[\s\S]*WHERE:[\s\S]*<\/state>/);
  assert.doesNotMatch(now, /<canon|<chronicle|<recent_exchanges|<director>|NAMES IN USE|CHARACTER ARC|PLAYER STANDING/, "no full scene dump");
  assert.ok(now.length < 8000, `state block stays small (${now.length})`);
  assert.match(now, /<player_action>\nI ask Wen for work\.\n<\/player_action>/);
  g.world.close();
});

test("lean <state> carries recorded facts verbatim (codes and log times don't drift)", async () => {
  const g = openGame(fs.mkdtempSync(path.join(os.tmpdir(), "lean-")), true);
  g.state.mode = { kind: "explore" };
  g.state.player.name = "Ilse Marrow";
  g.state.sim.canon = [{ t: 3, fact: "Rent reference code GR-7741-0906" }, { t: 4, fact: "Gate pass MNT-4-2207 logged in at 23:48" }];
  const f = fakeClient();
  const dm = new DungeonMaster(g.world, g.state, f.client, async () => null, null, false);
  await dm.turn("I check the gate log.", { onText: () => {} });
  const now = text(f.requests.at(-1).messages.at(-1));
  assert.match(now, /FACTS ON RECORD[\s\S]*MNT-4-2207 logged in at 23:48/);
  assert.match(now, /FACTS ON RECORD[\s\S]*GR-7741-0906/);
  assert.match(now, /TIME: Day \d+ \(\w+day\)/, "the weekday is given, never worked out");
});
