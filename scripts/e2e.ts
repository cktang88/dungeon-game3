/**
 * End-to-end test: drives the real CLI (src/index.ts) as a child process,
 * typing at its prompt like a player, against the live APIs. Costs a little.
 *
 *   npm run test:e2e
 *
 * Covers: new game -> character creation -> exploring -> a fight -> slash
 * commands -> quit -> relaunch and continue the same save -> state persisted.
 */
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { LORE_DIR, dbPath } from "../src/game.js";
import type { GameState } from "../src/state.js";
import { World } from "../src/world.js";

const SAVE = "e2e";
const SAVE_DIR = path.resolve("saves", SAVE);
const PROMPT = /\[(creation|explore|dialogue|combat|dead)\] › $/;
const TURN_TIMEOUT = 180_000;
const strip = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "");

class Cli {
  private proc: ChildProcessWithoutNullStreams;
  private buf = "";
  log = "";
  exited: Promise<number | null>;

  constructor() {
    this.proc = spawn("npx", ["tsx", "src/index.ts", "--save", SAVE], { env: process.env });
    const onData = (d: Buffer) => {
      const s = strip(d.toString());
      this.buf += s;
      this.log += s;
      process.stdout.write(s);
    };
    this.proc.stdout.on("data", onData);
    this.proc.stderr.on("data", onData);
    this.exited = new Promise((r) => this.proc.on("exit", r));
  }

  /** Wait until the output matches, return everything since the last wait. */
  async waitFor(re: RegExp, timeout = TURN_TIMEOUT): Promise<string> {
    const t0 = Date.now();
    while (!re.test(this.buf)) {
      if (Date.now() - t0 > timeout) throw new Error(`timeout waiting for ${re}\n--- output ---\n${this.buf.slice(-2000)}`);
      if (this.proc.exitCode !== null) throw new Error(`CLI exited (${this.proc.exitCode}) waiting for ${re}\n${this.buf.slice(-2000)}`);
      await new Promise((r) => setTimeout(r, 100));
    }
    const out = this.buf;
    this.buf = "";
    return out;
  }

  send(line: string) {
    process.stdout.write(line + "\n");
    this.proc.stdin.write(line + "\n");
  }

  /** Send a player action and return the DM's narration for it. */
  async act(line: string): Promise<string> {
    this.send(line);
    const out = await this.waitFor(PROMPT);
    return out.replace(PROMPT, "").trim();
  }
}

/** Read the live save (WAL mode allows reading while the CLI holds it open). */
function peek<T>(fn: (w: World) => T): T {
  const w = new World(dbPath(SAVE_DIR), LORE_DIR);
  try {
    return fn(w);
  } finally {
    w.close();
  }
}
const state = (): any => peek((w) => w.getKV<GameState>("state"));
const results: Array<[string, boolean, string?]> = [];
async function step(name: string, fn: () => Promise<void>) {
  const t0 = Date.now();
  try {
    await fn();
    results.push([`${name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`, true]);
  } catch (e) {
    results.push([name, false, e instanceof Error ? e.message.split("\n")[0] : String(e)]);
  }
}

async function main() {
  fs.rmSync(SAVE_DIR, { recursive: true, force: true });

  // ---------- session 1 ----------
  let cli = new Cli();
  let out = "";

  await step("boot + cold open narrates", async () => {
    out = await cli.waitFor(PROMPT);
    assert.match(out, /SALTGRAVE|█/);
    assert.match(out, /DM: .*haiku/i);
    const narration = out.split(/\/quit\n/).pop()!.replace(PROMPT, "").trim();
    assert.ok(narration.length > 150, `cold open too short: ${narration.length} chars`);
  });

  await step("character creation -> explore", async () => {
    let n = await cli.act(
      "I'm Vesna Kade, a Dividend nobody who fixes maintenance creatures for tips. My vice is Exchange betting. I'd die for my sister Ilka. Good with hands-on tech and keeping calm; bad with people. I want to become a real scientist someday.",
    );
    // The DM may ask a follow-up before finishing creation; answer up to twice.
    for (let i = 0; i < 2 && state().mode.kind === "creation"; i++) {
      n = await cli.act("That's everything — let's start.");
    }
    const s = state();
    assert.equal(s.mode.kind, "explore", `still in ${s.mode.kind}`);
    assert.match(s.player.name, /vesna/i);
    const total = Object.values(s.player.stats as Record<string, number>).reduce((a, b) => a + b, 0);
    assert.ok(total >= 4 && total <= 8, `stat total ${total}`);
    assert.ok(n.length > 80);
  });

  await step("explore: inspect jack finds a clue or rolls", async () => {
    const before = cli.log.length;
    await cli.act("I ask my familiar, quietly, whether there is anything hidden in its memory that it isn't telling me.");
    const s = state();
    const rolled = /⚄ /.test(cli.log.slice(before));
    assert.ok("self-message" in s.player.clues || rolled, "no clue found and no visible roll");
  });

  await step("/sheet /inv /clues /where are local and instant", async () => {
    for (const [cmd, re] of [
      ["/sheet", /"name": "Vesna/i],
      ["/inv", /×|pockets empty/],
      ["/clues", /self-message|nothing yet/],
      ["/where", /^(?![\s\S]*(type: location|## Secrets|clue `))[\s\S]*\w{4,}/],
    ] as const) {
      cli.send(cmd);
      const o = await cli.waitFor(PROMPT, 5000);
      assert.match(o, re, `${cmd} output`);
    }
  });

  await step("movement: leave the clinic to Kettle Street", async () => {
    await cli.act("I get dressed, take my things from the drawer, and walk out the front door onto Kettle Street.");
    const s = state();
    assert.notEqual(s.player.location, "locations/saltgrave/ninefold-clinic.md", "still in the clinic");
    assert.ok(peek((w) => w.exists(s.player.location)), "location document missing");
  });

  await step("world generation: going somewhere new creates a file", async () => {
    const before = listWorld();
    await cli.act("I duck into the narrowest alley off Kettle Street that I've never noticed before and follow it to wherever it leads.");
    const after = listWorld();
    const created = after.filter((f) => !before.includes(f));
    assert.ok(created.some((f) => f.startsWith("locations/")), `no new location file (new: ${created.join(", ") || "none"})`);
    assert.ok(after.includes(state().player.location), "player not in a world file");
  });

  const narrations: string[] = [];
  await step("combat: state machine enters combat, rounds resolve", async () => {
    const logStart = cli.log.length;
    narrations.push(await cli.act("A wiry man with a stun-prod blocks my way out of the alley and demands I sign a transfer of my Dividend to him. I refuse and swing at him."));
    assert.equal(state().mode.kind, "combat", "fight did not enter combat mode");
    // Finish the fight (or whatever it became) so the save is in a calm state.
    const tactics = [
      "I keep fighting — go for his knee, then grab the prod.",
      "I kick over the fabber kiosk's waste bin so it spills hot slag across his boots and shove past him.",
      "I'm losing. I throw my maintenance case at him and run for the street.",
      "I keep running and shout for anyone nearby.",
    ];
    for (let i = 0; i < tactics.length && state().mode.kind === "combat"; i++) narrations.push(await cli.act(tactics[i]));
    assert.notEqual(state().mode.kind, "combat", "fight never resolved after 5 rounds (fights should end in ~3-4)");
    assert.match(cli.log.slice(logStart), /⚄ (Body|Reflex|Tech|Wits|Nerve|Charm) -?\d+ vs \d+/, "no roll shown in the fight");
  });

  await step("narration never leaks dice / HP / rule numbers", async () => {
    const leaks = narrations.flatMap((n) => n.match(/[^.]*\b(hit points?|\bHP\b|\bDC\s*\d+)[^.]*|\[[^\]]*\b\d+\s*(\/|vs)\s*\d+[^\]]*\]/gi) ?? []);
    assert.equal(leaks.length, 0, `leaked mechanics: ${leaks.join(" | ")}`);
  });

  await step("no duplicate NPC files for one entity", async () => {
    const npcs = listWorld().filter((f) => f.startsWith("npcs/"));
    const muggers = npcs.filter((f) => /mugger|prod|thug|attacker|wiry|robber/.test(f));
    assert.ok(muggers.length <= 1, `duplicates: ${muggers.join(", ")}`);
  });

  await step("journal records events", async () => {
    const j = peek((w) => w.read("journal.md")) ?? "";
    assert.ok(j.split("\n").filter((l) => l.startsWith("- ")).length >= 2, "journal nearly empty");
  });

  let snapshot: any;
  await step("/quit saves and exits cleanly", async () => {
    snapshot = state();
    cli.send("/quit");
    await cli.waitFor(/Progress saved/, 10_000);
    assert.equal(await cli.exited, 0);
  });

  // ---------- session 2: continue ----------
  await step("relaunch continues the same save", async () => {
    cli = new Cli();
    await cli.waitFor(/Continue\? \[Y\/n\]/, 30_000);
    assert.match(cli.log, /Vesna/i);
    cli.send("y");
    await cli.waitFor(PROMPT, 30_000);
    const s = state();
    assert.equal(s.turn, snapshot.turn, "no turn should run on resume");
    assert.equal(s.player.location, snapshot.player.location);
  });

  await step("DM remembers context after resume", async () => {
    const n = await cli.act("Where am I right now, and what just happened to me?");
    assert.ok(n.length > 60);
    assert.equal(state().turn, snapshot.turn + 1);
    cli.send("/quit");
    await cli.waitFor(/Progress saved/, 10_000);
  });

  // ---------- report ----------
  console.log("\n\n================ E2E RESULTS ================");
  for (const [name, ok, err] of results) console.log(`${ok ? "PASS" : "FAIL"}  ${name}${err ? `\n      ${err}` : ""}`);
  const failed = results.filter((r) => !r[1]).length;
  const s = state();
  console.log(`\n${results.length - failed}/${results.length} passed — turns=${s.turn} hp=${s.player.hp}/${s.player.maxHp} credits=${s.player.credits} clues=${Object.keys(s.player.clues).join(",") || "none"} worldFiles=${listWorld().length}`);
  process.exit(failed ? 1 : 0);
}

function listWorld(): string[] {
  return peek((w) => w.ls(""));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
