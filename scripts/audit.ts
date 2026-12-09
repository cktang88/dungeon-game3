/**
 * Per-turn audit of playtest transcripts: measurement, not taste.
 *
 * A model labels each GAME turn (did the player gain something new? was it a
 * stall? which continuity errors, prose defects?) and code turns the labels into
 * metrics: progress rate, stall rate, longest stall run, errors per turn. Each
 * transcript is audited on its own (no pairing), several times if asked, so it
 * scales to many runs. Compare arms with --arms dirA:dirB.
 *
 *   npx tsx scripts/audit.ts --arms saves/evalA:saves/evalB [--samples 2] [--out x.jsonl]
 *   npx tsx scripts/audit.ts --files a.md,b.md
 *
 * CALIBRATION (5 transcripts x 3 samples, Ember): prose defects tracked a known
 * leak (the text-beat build: 5-7 vs 0-2), but gain/stall labels were noisy
 * (stall rate 0.21-0.54 on the same transcript) and didn't follow the careful
 * judges' momentum ranking. Trust it for objective defects, not for momentum.
 */
import fs from "node:fs";
import path from "node:path";
import { makeClient } from "../src/config.js";
import { firstJsonObject } from "../src/planner.js";

const arg = (k: string) => {
  const i = process.argv.indexOf(k);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const MODEL = process.env.JUDGE_MODEL ?? "meta/muse-ember-1.1:free";
const SAMPLES = Number(arg("--samples") ?? 1);
const CONC = Number(arg("--concurrency") ?? 8);

const SYSTEM = `You audit one playthrough of an LLM-narrated text RPG, turn by turn. Be strict and literal. For EVERY GAME turn (T1, T2, ...; skip T0), output:
- "gain": 1 if after this turn the player HAS something they didn't before: a new fact about the mystery, an item, access, a name with a reason to see them, a real consequence. 0 if they were refused, redirected to another gatekeeper, told what paperwork is needed, told something already known, or nothing happened.
- "stall": 1 if this turn repeats a wall, refusal or non-answer from an earlier turn (same obstacle, other words or another person), else 0.
- "errors": a list of concrete continuity errors IN THIS TURN, each citing the earlier turn it contradicts: times that don't fit earlier turns or the clock, an unshown time jump, a place/object/person described differently than before, the player's location or money not adding up, someone knowing what nobody told them, a set-up from earlier silently dropped. [] if none.
- "prose": a list of prose defects in this turn: first person narrator, wrong tense, leaked tags or code, meta commentary, a one-line turn, the narrator deciding for the player. [] if none.
Output ONLY JSON: {"turns": [{"t": 1, "gain": 0|1, "stall": 0|1, "errors": [...], "prose": [...]}, ...]}`;

interface TurnLabel {
  t: number;
  gain: number;
  stall: number;
  errors: string[];
  prose: string[];
}
export interface Metrics {
  turns: number;
  progress: number;
  stalls: number;
  longestDry: number;
  errorsPerTurn: number;
  proseDefects: number;
}

/** Labels -> metrics. longestDry: the longest run of consecutive turns with no gain. */
export function metrics(labels: TurnLabel[]): Metrics {
  const n = labels.length || 1;
  let run = 0;
  let longest = 0;
  for (const l of labels) {
    run = l.gain ? 0 : run + 1;
    longest = Math.max(longest, run);
  }
  return {
    turns: labels.length,
    progress: labels.filter((l) => l.gain).length / n,
    stalls: labels.filter((l) => l.stall).length / n,
    longestDry: longest,
    errorsPerTurn: labels.reduce((s, l) => s + l.errors.length, 0) / n,
    proseDefects: labels.reduce((s, l) => s + l.prose.length, 0),
  };
}

const client = makeClient();

async function audit(file: string): Promise<TurnLabel[] | null> {
  const text = fs.readFileSync(file, "utf8").replace(/^# .*\n/, "");
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await client.messages.create({
        model: MODEL,
        max_tokens: 16000,
        output_config: { effort: process.env.JUDGE_EFFORT ?? "low" } as never,
        system: SYSTEM,
        messages: [{ role: "user", content: `${text}\n\nAudit every GAME turn. JSON only.` }],
      }, { timeout: 240_000, maxRetries: 2 });
      const d = firstJsonObject(r.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("")) as { turns?: unknown };
      if (!Array.isArray(d.turns) || d.turns.length < 3) continue;
      return d.turns.map((x) => {
        const o = (x ?? {}) as Record<string, unknown>;
        return { t: Number(o.t), gain: Number(o.gain) ? 1 : 0, stall: Number(o.stall) ? 1 : 0, errors: Array.isArray(o.errors) ? o.errors.map(String) : [], prose: Array.isArray(o.prose) ? o.prose.map(String) : [] };
      });
    } catch (e) {
      if (attempt === 2) console.error(`${file}: ${e instanceof Error ? e.message : e}`);
    }
  }
  return null;
}

async function pool<T>(jobs: Array<() => Promise<T>>, n: number): Promise<T[]> {
  const out: T[] = [];
  let k = 0;
  await Promise.all(Array.from({ length: Math.min(n, jobs.length) }, async () => {
    while (k < jobs.length) {
      const j = k++;
      out[j] = await jobs[j]();
    }
  }));
  return out;
}

// Every transcript under d: run-N/transcript.md at any depth, or loose *.md files.
const runs = (d: string): string[] =>
  fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(d, e.name);
    if (e.isDirectory()) return runs(p);
    return e.name.endsWith(".md") ? [p] : [];
  });

async function main() {
  const arms: Array<{ name: string; files: string[] }> = [];
  if (arg("--arms")) for (const d of arg("--arms")!.split(":")) arms.push({ name: d, files: runs(d) });
  else arms.push({ name: "files", files: (arg("--files") ?? "").split(",").filter(Boolean) });
  const jobs: Array<() => Promise<{ arm: string; file: string; m: Metrics; labels: TurnLabel[] } | null>> = [];
  for (const a of arms) for (const f of a.files) for (let s = 0; s < SAMPLES; s++) jobs.push(async () => {
    const l = await audit(f);
    return l ? { arm: a.name, file: f, m: metrics(l), labels: l } : null;
  });
  console.error(`${jobs.length} audits (${MODEL})`);
  const res = (await pool(jobs, CONC)).filter((x): x is NonNullable<typeof x> => !!x);
  const out = arg("--out");
  if (out) fs.writeFileSync(out, res.map((r) => JSON.stringify(r)).join("\n") + "\n");
  const keys: Array<keyof Metrics> = ["progress", "stalls", "longestDry", "errorsPerTurn", "proseDefects"];
  console.log(`${"arm".padEnd(34)} ${"n".padStart(3)} ${keys.map((k) => k.padStart(13)).join("")}`);
  for (const a of arms) {
    const rs = res.filter((r) => r.arm === a.name);
    const avg = (k: keyof Metrics) => rs.reduce((s, r) => s + r.m[k], 0) / (rs.length || 1);
    console.log(`${a.name.slice(-34).padEnd(34)} ${String(rs.length).padStart(3)} ${keys.map((k) => avg(k).toFixed(2).padStart(13)).join("")}`);
  }
  if (arms.length === 1) for (const r of res) console.log(`${r.file}: ${keys.map((k) => `${k} ${r.m[k].toFixed(2)}`).join(", ")}`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
