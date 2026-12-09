/**
 * Blind pairwise judging of playtest transcripts, at scale.
 *
 * Each pair is judged in BOTH orders (A/B swapped) to cancel position bias, and
 * optionally several times. Prints per-dimension means, the win rate of the
 * second arm, and a sign-test p-value. Writes every verdict to --out as JSONL.
 *
 *   npx tsx scripts/judge.ts --pairs a1.md:b1.md,a2.md:b2.md [--samples 2]
 *   npx tsx scripts/judge.ts --arms saves/evalA:saves/evalB   (pairs run-N with run-N)
 *
 * The judge model defaults to JUDGE_MODEL or meta/muse-ember-1.1:free.
 *
 * CALIBRATION (3 pairs from rounds 5-7, 3 samples x 2 orders): Ember agreed with
 * the in-session blind judges on continuity (the old build had fewer errors) but
 * reversed them on momentum and overall (it preferred the old build 17/18 where
 * all six careful judges preferred the new one). Don't use its overall
 * preference as a verdict.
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
const OUT = arg("--out");
const CONC = Number(arg("--concurrency") ?? 8);
export const DIMS = ["continuity", "momentum", "characters", "world", "pull", "overall"] as const;

function pairsFromArgs(): Array<[string, string]> {
  const p = arg("--pairs");
  if (p) return p.split(",").map((x) => x.split(":") as [string, string]);
  const arms = arg("--arms");
  if (!arms) throw new Error("--pairs or --arms required");
  const [a, b] = arms.split(":");
  const runs = (d: string) => fs.readdirSync(d).filter((x) => /^run-\d+$/.test(x) && fs.existsSync(path.join(d, x, "transcript.md")));
  const common = runs(a).filter((r) => runs(b).includes(r));
  return common.map((r) => [path.join(a, r, "transcript.md"), path.join(b, r, "transcript.md")]);
}

const SYSTEM = `You are a demanding critic judging two playthroughs of the same LLM-narrated text RPG (year 2100, a dry coastal city; the player wakes at a memory clinic with 72 hours removed). The same automated player played both. Judge ONLY the GAME's text, not the player's lines.

Look for: continuity errors (times that don't fit earlier turns or the clock, unshown time jumps, objects/places/people described inconsistently, the player's location or money not adding up, set-ups that silently vanish), people knowing what nobody told them, stalls and refusal loops (the same wall over and over, fake progress), prose defects (wrong person or tense, leaked tags or code, meta commentary, one-line turns). And what's good: momentum, distinct characters with their own agendas, a living world, pull (would a real player keep going).

Count concrete errors with turn numbers first, then score. Output ONLY JSON:
{"errors_A": ["T12: ..."], "errors_B": ["..."], "A": {"continuity": 1-10, "momentum": 1-10, "characters": 1-10, "world": 1-10, "pull": 1-10, "overall": 1-10}, "B": {same}, "winner": "A" | "B" | "tie", "margin": 0-3, "why": "two sentences"}`;

type Scores = Record<(typeof DIMS)[number], number>;
interface Verdict {
  pair: number;
  order: "AB" | "BA";
  first: Scores;
  second: Scores;
  /** +1: the pair's second transcript won, -1: the first, 0 tie */
  pref: number;
  why: string;
  errors: [number, number];
}

const client = makeClient();
const strip = (t: string) => t.replace(/^# .*\n/, "");

async function judgeOnce(i: number, first: string, second: string, order: "AB" | "BA"): Promise<Verdict | null> {
  const [A, B] = order === "AB" ? [first, second] : [second, first];
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await client.messages.create({
        model: MODEL,
        max_tokens: 12000,
        output_config: { effort: process.env.JUDGE_EFFORT ?? "low" } as never,
        system: SYSTEM,
        messages: [{ role: "user", content: `TRANSCRIPT A\n\n${strip(A)}\n\n=====\n\nTRANSCRIPT B\n\n${strip(B)}\n\nJudge them. JSON only.` }],
      }, { timeout: 240_000, maxRetries: 2 });
      const text = r.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
      const d = firstJsonObject(text) as Record<string, unknown>;
      const sc = (x: unknown): Scores | null => {
        const o = (x ?? {}) as Record<string, unknown>;
        const s = Object.fromEntries(DIMS.map((k) => [k, Number(o[k])])) as Scores;
        return DIMS.every((k) => Number.isFinite(s[k]) && s[k] >= 1 && s[k] <= 10) ? s : null;
      };
      const a = sc(d.A);
      const b = sc(d.B);
      if (!a || !b) continue;
      const w = String(d.winner ?? "").toUpperCase();
      const prefAB = w === "B" ? 1 : w === "A" ? -1 : 0;
      const nA = Array.isArray(d.errors_A) ? d.errors_A.length : 0;
      const nB = Array.isArray(d.errors_B) ? d.errors_B.length : 0;
      return order === "AB"
        ? { pair: i, order, first: a, second: b, pref: prefAB, why: String(d.why ?? ""), errors: [nA, nB] }
        : { pair: i, order, first: b, second: a, pref: -prefAB, why: String(d.why ?? ""), errors: [nB, nA] };
    } catch (e) {
      if (attempt === 2) console.error(`pair ${i} ${order}: ${e instanceof Error ? e.message : e}`);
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

/** Two-sided sign test: probability of a split at least this lopsided by chance. */
export function signTest(wins: number, losses: number): number {
  const n = wins + losses;
  if (!n) return 1;
  const k = Math.min(wins, losses);
  let p = 0;
  let c = 1; // C(n, 0)
  for (let i = 0; i <= k; i++) {
    p += c;
    c = (c * (n - i)) / (i + 1);
  }
  return Math.min(1, (2 * p) / 2 ** n);
}

async function main() {
  const pairs = pairsFromArgs();
  const text = pairs.map(([a, b]) => [fs.readFileSync(a, "utf8"), fs.readFileSync(b, "utf8")] as const);
  const jobs: Array<() => Promise<Verdict | null>> = [];
  for (let i = 0; i < pairs.length; i++) for (let s = 0; s < SAMPLES; s++) for (const o of ["AB", "BA"] as const) jobs.push(() => judgeOnce(i, text[i][0], text[i][1], o));
  console.error(`${pairs.length} pairs x ${SAMPLES} samples x 2 orders = ${jobs.length} judgments (${MODEL})`);
  const vs = (await pool(jobs, CONC)).filter((v): v is Verdict => !!v);
  if (OUT) fs.writeFileSync(OUT, vs.map((v) => JSON.stringify({ ...v, files: pairs[v.pair] })).join("\n") + "\n");
  const mean = (f: (v: Verdict) => number) => vs.reduce((n, v) => n + f(v), 0) / (vs.length || 1);
  console.log(`judgments: ${vs.length}/${jobs.length}`);
  console.log(`dimension     first  second  diff`);
  for (const k of DIMS) console.log(`${k.padEnd(12)} ${mean((v) => v.first[k]).toFixed(2).padStart(6)} ${mean((v) => v.second[k]).toFixed(2).padStart(7)} ${(mean((v) => v.second[k] - v.first[k]) >= 0 ? "+" : "") + mean((v) => v.second[k] - v.first[k]).toFixed(2)}`);
  const w = vs.filter((v) => v.pref > 0).length;
  const l = vs.filter((v) => v.pref < 0).length;
  console.log(`errors counted: first ${mean((v) => v.errors[0]).toFixed(1)}, second ${mean((v) => v.errors[1]).toFixed(1)}`);
  console.log(`second preferred ${w}, first preferred ${l}, ties ${vs.length - w - l}; sign test p = ${signTest(w, l).toFixed(3)}`);
  // position bias check: how often the transcript shown as A won
  const aWins = vs.filter((v) => (v.order === "AB" ? v.pref < 0 : v.pref > 0)).length;
  console.log(`position check: the transcript shown first won ${aWins}/${w + l} decided judgments`);
  for (let i = 0; i < pairs.length; i++) {
    const p = vs.filter((v) => v.pair === i);
    console.log(`pair ${i}: ${p.map((v) => `${v.order}:${v.pref > 0 ? "second" : v.pref < 0 ? "first" : "tie"} (${v.first.overall}-${v.second.overall})`).join("  ")}`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
