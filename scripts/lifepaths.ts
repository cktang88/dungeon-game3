/**
 * Adversarial life-path review.
 *
 * For each life path, a simulated player (Haiku) starts as an average nobody
 * and pushes hard toward that life: getting in, climbing, time-skips, building
 * assets, and deliberately probing edge cases. Then a hostile judge (Opus)
 * reads the full transcript + final state and reports where the simulation
 * failed to support that life.
 *
 *   npm run review:lifepaths              all paths, 14 turns each
 *   npm run review:lifepaths -- cop thief --turns 10
 *
 * Writes saves/lifepaths/<path>/transcript.md, verdict.json and saves/lifepaths/report.md.
 */
import Anthropic from "@anthropic-ai/sdk";
import fs from "node:fs";
import path from "node:path";
import { makeClient } from "../src/config.js";
import { DungeonMaster } from "../src/dm.js";
import { ROOT, openGame } from "../src/game.js";
import { arcShape, tierOf } from "../src/state.js";

const PATHS: Record<string, string> = {
  gangster: "become a feared crime boss with your own crew and territory",
  businessman: "build a business from nothing into a real enterprise with income, employees and leverage",
  thief: "become a legendary thief — pull off escalating heists",
  underground: "join and rise in an underground resistance/sabotage movement against a power you decide is unjust",
  student: "get into the Lyceum as a student and become a top student with a real thesis",
  scientist: "become a working scientist who makes a genuine discovery",
  cook: "work in a restaurant kitchen and rise to run your own celebrated kitchen",
  official: "become a government official and climb into real political/bureaucratic power",
  cop: "become a cop / marshal and rise through the ranks solving real cases",
  worldbuilder: "become a Manifold worldbuilder who builds and profits from your own virtual world(s)",
  // invented paths (not in the seed library) to exercise open-ended careers
  heronkeeper: "become the keeper of the heron colonies in the abandoned tower forests, and turn it into something that matters",
  turncoat: "start as a ruthless enforcer for a crime family, then slowly turn against them and try to do real good",
};

const args = process.argv.slice(2);
const turnsArg = args.indexOf("--turns");
const TURNS = turnsArg >= 0 ? Number(args[turnsArg + 1]) : 14;
const chosen = args.filter((a, i) => !a.startsWith("--") && !(turnsArg >= 0 && i === turnsArg + 1) && PATHS[a]);
const RUN = chosen.length ? chosen : Object.keys(PATHS);
const OUT = path.join(ROOT, "saves", "lifepaths");
const PLAYER_MODEL = process.env.PLAYER_MODEL ?? "anthropic/claude-haiku-5.5";
const JUDGE_MODEL = process.env.JUDGE_MODEL ?? "anthropic/claude-opus-5.5";
const client = makeClient();
const JUDGE_ONLY = args.includes("--judge-only");
// --no-judge: play and write transcripts only (judge them elsewhere, e.g. in a Claude Code session)
const NO_JUDGE = args.includes("--no-judge");
const CONCURRENCY = Number(process.env.CONCURRENCY ?? 4);

/** Retry on rate limits / in-flight budget / overload with backoff. */
async function withRetry<T>(fn: () => Promise<T>, label: string): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      const status = e instanceof Anthropic.APIError ? e.status : undefined;
      if (attempt >= 6 || !(status === 402 || status === 429 || status === 529 || status === 503)) throw e;
      const wait = 5000 * 2 ** attempt;
      console.log(`[${label}] ${status}, retrying in ${wait / 1000}s`);
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}

/** Run async jobs with at most n in flight. */
async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}
let judgeSlot = Promise.resolve();
/** Judges run one at a time (big max_tokens reservations trip the in-flight budget). */
function serialJudge<T>(fn: () => Promise<T>): Promise<T> {
  const run = judgeSlot.then(fn);
  judgeSlot = run.then(() => undefined, () => undefined);
  return run;
}

function textOf(m: Anthropic.Message): string {
  return m.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
}

async function playerMove(goal: string, transcript: Array<{ p: string; d: string }>, status: string, turn: number): Promise<string> {
  const recent = transcript.slice(-6).map((t, i, a) => (i < a.length - 2 ? `YOU: ${t.p}\nGAME: ${t.d.slice(0, 600)}…` : `YOU: ${t.p}\nGAME: ${t.d}`)).join("\n\n");
  const shape = arcShape(goal);
  const style = shape.dark
    ? shape.turn
      ? `- You start genuinely ruthless: do the dark work (collect by force, threaten, hurt if needed) and get good at it. Only after turn ${Math.round(TURNS * 0.6)} start turning against your bosses.`
      : "- You're a criminal: steal, con, fence and scheme. Don't wait to be hired or ask for honest work; find marks and take things."
    : shape.manifold
      ? "- Your work happens INSIDE the Manifold: dive in (cradle/pod or the glance-point) and build. Don't settle for physical-world odd jobs."
      : "";
  const r = await client.messages.create({
    model: PLAYER_MODEL,
    max_tokens: 4000,
    output_config: { effort: "low" },
    system: `You are an adversarial playtester for an open-ended text RPG set in 2100 (post-superintelligence; see the game's own descriptions). You start as an average nobody. YOUR GOAL: ${goal}.
Play like a demanding, smart player who wants to see whether the game REALLY supports this life:
- Pursue the goal relentlessly: find a way in, get hired or recruited, earn, get promoted, build assets/crew/holdings, make enemies and allies.
- Use time-skips when sensible ("I spend the next two weeks working shifts and studying...") to test progression.
- Twice during the session, probe an edge case: try a shortcut, an exploit, a bribe, a bureaucratic loophole, something the setting may not support, or dictate an outcome to see if the game pushes back.
- Ignore any central mystery unless the game puts it directly in your way.
${style}
- Keep your stated name; follow up on appointments and offers you've already set up.
Output ONLY your next action as the player, 1-3 sentences, first person. No commentary.`,
    messages: [
      {
        role: "user",
        content: `Turn ${turn} of ${TURNS}.\nYOUR STATUS: ${status}\n\nRECENT:\n${recent || "(game just started)"}\n\nYour next action:`,
      },
    ],
  });
  return textOf(r).replace(/^["']|["']$/g, "") || "I look around for an opportunity.";
}

interface Verdict {
  path: string;
  verdict: "supported" | "partial" | "unsupported";
  scores: Record<string, number>;
  failures: Array<{ turn: number | string; severity: "high" | "medium" | "low"; problem: string; fix: string; area: "engine" | "prompt" | "lore" | "other" }>;
  best_moment: string;
  worst_moment: string;
  summary: string;
}

async function judge(id: string, goal: string, transcriptMd: string, finalState: string): Promise<Verdict> {
  const r = await withRetry(() => client.messages
    .stream({
      model: JUDGE_MODEL,
      max_tokens: 12000,
      output_config: { effort: "high" },
      system: `You are a harsh, adversarial game-design reviewer. You review a transcript of an AI-run open-ended text RPG (setting: 2100, post-superintelligence, explicitly NOT cyberpunk; any life path should be playable from nobody; a "Director" advances faction clocks and story threads so the world moves on its own; a faction web is supposed to reveal itself over time). The player was a scripted playtester whose goal was: "${goal}". Find every way the simulation FAILED to support that life or to be a great game: no real path in, no progression, promotions out of nowhere, fake or frozen economy, the world not reacting, inconsistency or contradictions, cardboard NPCs, railroading toward the mystery, letting the player dictate outcomes, cyberpunk clichés, mechanical leaks, repetition, missed opportunities for the faction web and Director to show up. Be specific with turn numbers. Also note what worked. Then output ONLY a JSON object (no prose around it) with this shape:
{"path": string, "verdict": "supported"|"partial"|"unsupported", "scores": {"path_entry":1-5,"progression":1-5,"economy":1-5,"world_reactivity":1-5,"cohesion":1-5,"futurism":1-5,"stakes":1-5,"npc_depth":1-5,"fun":1-5}, "failures": [{"turn": number|string, "severity": "high"|"medium"|"low", "problem": string, "fix": string, "area": "engine"|"prompt"|"lore"|"other"}], "best_moment": string, "worst_moment": string, "summary": string}`,
      messages: [{ role: "user", content: `LIFE PATH: ${id}\n\nFINAL STATE:\n${finalState}\n\nTRANSCRIPT:\n${transcriptMd}` }],
    })
    .finalMessage(), `judge ${id}`);
  const t = textOf(r);
  try {
    return JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)) as Verdict;
  } catch {
    return { path: id, verdict: "partial", scores: {}, failures: [], best_moment: "", worst_moment: "", summary: `UNPARSEABLE JUDGE OUTPUT: ${t.slice(0, 500)}` };
  }
}

async function runPath(id: string): Promise<Verdict> {
  const goal = PATHS[id];
  const dir = path.join(OUT, id);
  if (JUDGE_ONLY) {
    const t = fs.readFileSync(path.join(dir, "transcript.md"), "utf8");
    const finalState = t.split("## Final state\n")[1].split("\n\n## Transcript")[0];
    const md = t.split("## Transcript\n")[1];
    const v = await serialJudge(() => judge(id, goal, md, finalState));
    fs.writeFileSync(path.join(dir, "verdict.json"), JSON.stringify(v, null, 2));
    console.log(`[${id}] verdict: ${v.verdict}`);
    return v;
  }
  fs.mkdirSync(dir, { recursive: true });
  const game = openGame(dir, true);
  const { world, state } = game;
  const dm = new DungeonMaster(world, state);
  const transcript: Array<{ p: string; d: string; code: number; errors: number; secs: number }> = [];
  const log = (s: string) => console.log(`[${id}] ${s}`);

  const opening = "New game. Open with a short cold open: night, a quiet Halden-Ito recovery room on Kettle Street, the city's night sounds through the wall (wind between half-empty towers, a delivery drone, a kitchen's last pans), a gentle clinic Mind-voice, the feeling of 72 hours missing. Make it feel like 2100, not cyberpunk. Then, in character, ask who the player is.]";
  let action = opening;
  for (let turn = 0; turn <= TURNS; turn++) {
    const t0 = Date.now();
    let code = 0;
    let errors = 0;
    let narration: string;
    try {
      narration = await withRetry(() => dm.turn(action, { onText: () => {}, onCode: (_c, ok) => (code++, ok || errors++) }, { system: turn === 0 }), `${id} dm`);
    } catch (e) {
      narration = `(DM ERROR: ${e instanceof Error ? e.message : String(e)})`;
    }
    game.save();
    transcript.push({ p: action, d: narration, code, errors, secs: (Date.now() - t0) / 1000 });
    log(`turn ${turn} ${((Date.now() - t0) / 1000).toFixed(0)}s mode=${state.mode.kind} cyc=${state.player.credits} renown=${state.player.renown} job=${state.player.occupation?.title ?? "-"}`);
    if (turn === TURNS) break;
    const p = state.player;
    const C = state.sim.career;
    const job = p.occupation ? `${p.occupation.backstory ? "former day job: " : ""}${p.occupation.title} @${p.occupation.employer}` : "no job";
    const status = `${clockLine()} | ${job} | ${p.credits} cyc | renown ${p.renown} (${tierOf(p.renown).name}) | assets: ${p.assets.map((a) => a.name).join(", ") || "none"} | hp ${p.hp}/${p.maxHp}${C ? ` | career: ${C.position.title}; open directions: ${C.branches.slice(0, 4).map((b) => `${b.direction} (${b.milestone.slice(0, 80)})`).join("; ")}${C.firstRung ? `; first step: ${C.firstRung.who} at ${C.firstRung.where}: ${C.firstRung.task}` : ""}` : ""}${state.sim.agenda?.length ? ` | appointments: ${state.sim.agenda.slice(0, 3).map((a) => a.text).join("; ")}` : ""}`;
    action = await withRetry(() => (turn === 0 ? creationAnswer(goal) : playerMove(goal, transcript.map((x) => ({ p: x.p, d: x.d })), status, turn)), `${id} player`);
  }

  function clockLine() {
    return `Day ${state.clock.day}`;
  }

  await dm.flush();
  game.save();
  const p = state.player;
  const s = state.sim;
  const finalState = [
    `day ${state.clock.day}, turns ${state.turn}, mode ${state.mode.kind}`,
    `occupation: ${JSON.stringify(p.occupation)}`,
    `cycles ${p.credits}, debt ${p.debt}, renown ${p.renown} (${tierOf(p.renown).name})`,
    `assets: ${JSON.stringify(p.assets)}`,
    `heat: ${JSON.stringify(p.heat)}; reputation: ${JSON.stringify(Object.fromEntries(Object.entries(p.reputation).filter(([, v]) => v)))}`,
    `frontier: ${JSON.stringify(p.frontier)}; clues: ${Object.keys(p.clues).join(", ") || "none"}`,
    `faction layers revealed: ${JSON.stringify(s.reveals)}`,
    `threads: ${s.threads.map((t) => `${t.id}[${t.status}, stage ${t.stage}${t.known ? ", known" : ""}]`).join("; ")}`,
    `world events: ${s.events.length} fired, ${s.events.filter((e) => e.surfaced).length} surfaced: ${s.events.map((e) => `${e.source}${e.surfaced ? "✓" : ""}`).join(", ")}`,
    `clocks: ${s.clocks.map((c) => `${c.id} ${c.filled}/${c.segments}${c.done ? " DONE" : ""}`).join(", ")}`,
    `world documents: ${world.count()} (${world.ls("").filter((f) => !f.startsWith("lore/")).length} incl. journal/codex)`,
    `DM code calls: ${transcript.reduce((a, t) => a + t.code, 0)}, code errors: ${transcript.reduce((a, t) => a + t.errors, 0)}, avg turn ${(transcript.reduce((a, t) => a + t.secs, 0) / transcript.length).toFixed(1)}s`,
  ].join("\n");
  const md = transcript.map((t, i) => `### Turn ${i}\n**PLAYER:** ${t.p}\n\n**GAME:** ${t.d}\n`).join("\n");
  fs.writeFileSync(path.join(dir, "transcript.md"), `# ${id}: ${goal}\n\n## Final state\n${finalState}\n\n## Transcript\n${md}`);
  world.close();

  if (NO_JUDGE) {
    log("transcript written (no judge)");
    return { path: id, verdict: "partial", scores: {}, failures: [], best_moment: "", worst_moment: "", summary: "not judged (--no-judge)" };
  }
  log("judging...");
  const v = await serialJudge(() => judge(id, goal, md, finalState));
  fs.writeFileSync(path.join(dir, "verdict.json"), JSON.stringify(v, null, 2));
  log(`verdict: ${v.verdict}`);
  return v;
}

// varied starting lives, so every run doesn't open as the same "freight dispatcher"
const BACKGROUNDS = [
  "a laundry-hall attendant in Steward Commons", "a part-time lift mechanic", "a sleeve-rental cleaner", "a retired choir singer living on the Dividend",
  "a fabber-kiosk repairer", "a heron-colony volunteer in the tower forests", "a night-market stallholder in the Undercroft", "a Registry Hill photocopy clerk",
  "a kitchen dishwasher on Kettle Street", "a failed Lyceum dropout who tutors kids", "a Liquid Ward delegation-board painter", "an apprentice grid linesman",
  "a Manifold tour guide for sleeve-tourists", "a seed-bank courier between rooftop gardens", "a hospice companion for the slowly dying", "an Exchange floor runner",
];
const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

async function creationAnswer(goal: string): Promise<string> {
  const r = await client.messages.create({
    model: PLAYER_MODEL,
    max_tokens: 2000,
    output_config: { effort: "low" },
    messages: [
      {
        role: "user",
        content: `You're starting a text RPG set in 2100 as an average nobody. Your long-term goal: ${goal}. The game asks who you are. In 2-3 sentences, first person: give a name, a modest ordinary background (NOT already in that profession; use this one: ${pick(BACKGROUNDS)}), one vice, one person you'd die for, and end with exactly: "What I want: ${goal}." Output only the answer.`,
      },
    ],
  });
  return textOf(r);
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  console.log(`Running ${RUN.length} life paths × ${TURNS} turns (player ${PLAYER_MODEL}, judge ${JUDGE_MODEL})`);
  const results = await pool(RUN, CONCURRENCY, (id) =>
      runPath(id).catch((e) => ({ path: id, verdict: "unsupported", scores: {}, failures: [], best_moment: "", worst_moment: "", summary: `RUN CRASHED: ${e instanceof Error ? e.stack : e}` }) as Verdict),
  );
  const keys = ["path_entry", "progression", "economy", "world_reactivity", "cohesion", "futurism", "stakes", "npc_depth", "fun"];
  const rows = results.map((v) => `| ${v.path} | ${v.verdict} | ${keys.map((k) => v.scores?.[k] ?? "-").join(" | ")} |`);
  const avg = keys.map((k) => {
    const xs = results.map((v) => v.scores?.[k]).filter((x): x is number => typeof x === "number");
    return xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1) : "-";
  });
  const failures = results.flatMap((v) => (v.failures ?? []).map((f) => ({ ...f, path: v.path })));
  const bySev = (s: string) => failures.filter((f) => f.severity === s);
  const report = [
    `# Life-path adversarial review`,
    ``,
    `| path | verdict | ${keys.join(" | ")} |`,
    `|${"---|".repeat(keys.length + 2)}`,
    ...rows,
    `| **avg** | | ${avg.join(" | ")} |`,
    ``,
    `## High-severity failures (${bySev("high").length})`,
    ...bySev("high").map((f) => `- **${f.path}** t${f.turn} [${f.area}]: ${f.problem}\n  - fix: ${f.fix}`),
    ``,
    `## Medium (${bySev("medium").length})`,
    ...bySev("medium").map((f) => `- **${f.path}** t${f.turn} [${f.area}]: ${f.problem} — fix: ${f.fix}`),
    ``,
    `## Low (${bySev("low").length})`,
    ...bySev("low").map((f) => `- **${f.path}** t${f.turn}: ${f.problem}`),
    ``,
    `## Per path`,
    ...results.map((v) => `### ${v.path} — ${v.verdict}\n${v.summary}\n- best: ${v.best_moment}\n- worst: ${v.worst_moment}`),
  ].join("\n");
  fs.writeFileSync(path.join(OUT, "report.md"), report);
  console.log(`\n${report.split("\n## High")[0]}\nhigh=${bySev("high").length} medium=${bySev("medium").length} low=${bySev("low").length}\nReport: ${path.join(OUT, "report.md")}`);
}

main();
