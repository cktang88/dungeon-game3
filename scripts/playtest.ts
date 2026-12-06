/**
 * Playtest with a simulated ordinary player, the way GitHub issue #1 measured the game:
 * Haiku plays like a normal person (short casual inputs, knows only what the game has
 * shown it), with one of the issue's personas. Writes transcripts only; judge them
 * blind elsewhere (e.g. subagents in a Claude Code session).
 *
 *   npx tsx scripts/playtest.ts --persona goal --turns 40 --runs 2 --out saves/playtest-goal
 *   personas: goal | explorer | social | bored
 */
import Anthropic from "@anthropic-ai/sdk";
import fs from "node:fs";
import path from "node:path";
import { makeClient } from "../src/config.js";
import { DungeonMaster } from "../src/dm.js";
import { ROOT, openGame } from "../src/game.js";
import * as machine from "../src/machine.js";

const args = process.argv.slice(2);
const arg = (k: string) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined);
const TURNS = Number(arg("--turns") ?? 40);
const RUNS = Number(arg("--runs") ?? 1);
const PERSONA = arg("--persona") ?? "goal";
const OUT = path.join(ROOT, arg("--out") ?? `saves/playtest-${PERSONA}`);
const PLAYER_MODEL = process.env.PLAYER_MODEL ?? "anthropic/claude-haiku-5.5";
// older checkouts (for A/B baselines) have no shared OPENING
const OPENING: string =
  (machine as { OPENING?: string }).OPENING ??
  "New game. Open with a short cold open: night, a quiet Halden-Ito recovery room on Kettle Street, the city's night sounds through the wall (wind between half-empty towers, a delivery drone, a kitchen's last pans), a gentle clinic Mind-voice, the feeling of 72 hours missing. Make it feel like 2100, not cyberpunk. Then, in character (the clinic voice or the player's own familiar waking up), ask who the player is.";

const PERSONAS: Record<string, string> = {
  goal: "You pick a concrete goal early from what the game shows you (a person to find, a job to land, a question to answer) and chase it: you go places in person, talk to lots of people, do things. You follow up on what people tell you and on appointments you made.",
  explorer: "You poke at things, go places, open doors, look around, follow whatever seems interesting.",
  social: "You talk to characters a lot, ask them questions, get to know them, pick a goal from those conversations and chase it.",
  bored: "You get bored fast. When a scene turns into waiting, procedure or paperwork you leave, push, or type SKIP or NEXT. You want things to happen.",
};

const client = makeClient();

async function withRetry<T>(fn: () => Promise<T>, label: string): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      const status = e instanceof Anthropic.APIError ? e.status : undefined;
      if (attempt >= 6 || !(status === 402 || status === 429 || status === 529 || status === 503 || status === 500 || status === 502)) throw e;
      const wait = 5000 * 2 ** attempt;
      console.log(`[${label}] ${status}, retrying in ${wait / 1000}s`);
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}

async function playerMove(history: Array<{ p: string; d: string }>, turn: number): Promise<string> {
  const recent = history.slice(-10).map((t) => `YOU: ${t.p}\nGAME: ${t.d}`).join("\n\n");
  const r = await client.messages.create({
    model: PLAYER_MODEL,
    max_tokens: 3000,
    output_config: { effort: "low" },
    system: `You are playing a text adventure game like a normal person would. ${PERSONAS[PERSONA] ?? PERSONAS.goal}
Type short, casual inputs like a real player (usually 3-20 words, lowercase is fine, first person or plain commands). You only know what the game has shown you. Don't narrate outcomes; just say what you do or say. If the game asks you something, answer it in character. Output ONLY your next input.`,
    messages: [{ role: "user", content: `Turn ${turn}.\n\n${recent || "(the game is starting)"}\n\nYour next input:` }],
  });
  const t = r.content.filter((b): b is Anthropic.TextBlock => b.type === "text").map((b) => b.text).join("").trim();
  return t.replace(/^["']|["']$/g, "") || "look around";
}

async function run(n: number) {
  const dir = path.join(OUT, `run-${n}`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const game = openGame(dir, true);
  const dm = new DungeonMaster(game.world, game.state);
  const hist: Array<{ p: string; d: string; at: string }> = [];
  let action = OPENING;
  for (let turn = 0; turn <= TURNS; turn++) {
    let d: string;
    try {
      d = await withRetry(() => dm.turn(action, { onText: () => {}, onBeat: (e) => console.log(`[run ${n}] T${turn} beat rejected: ${e.join(" | ").slice(0, 400)}`) }, { system: turn === 0 }), `run ${n} dm`);
    } catch (e) {
      d = `(DM ERROR: ${e instanceof Error ? e.message : String(e)})`;
    }
    game.save();
    const c = game.state.clock;
    hist.push({ p: turn === 0 ? "(opening)" : action, d, at: `Day ${c.day} ${String(Math.floor(c.minute / 60)).padStart(2, "0")}:${String(c.minute % 60).padStart(2, "0")}` });
    const beat = (game.state.sim.beats ?? []).at(-1);
    console.log(`[run ${n}] T${turn} ${hist.at(-1)!.at}${beat?.t === game.state.turn - 1 ? ` decided: ${beat.changes.slice(0, 120)}` : " (no decision)"}`);
    fs.writeFileSync(path.join(dir, "transcript.md"), `# Playtest (${PERSONA}) run ${n}\n\n${hist.map((h, i) => `## T${i}\n\n**PLAYER:** ${h.p}\n\n**GAME:** ${h.d}\n`).join("\n")}`);
    if (turn === TURNS) break;
    action = await withRetry(() => playerMove(hist.slice(turn === 0 ? 0 : 0).map((h) => ({ p: h.p, d: h.d })), turn + 1), `run ${n} player`);
  }
  await dm.flush();
  game.save();
  game.world.close();
}

await Promise.all(Array.from({ length: RUNS }, (_, i) => run(i + 1)));
console.log(`transcripts: ${OUT}/run-*/transcript.md`);
