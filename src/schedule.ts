/**
 * NPC schedules: people get on with their own lives.
 *
 * The people who matter in this game (those the player has met, those at the
 * player's location, those who've heard about the player) each get a short plan
 * for the next day or so, drawn from their own wants, fears and memory: a shift,
 * an errand, a meeting, a move against a rival, a reaction to what they've heard.
 * When a step's time comes it happens off-screen: they move, remember it, and the
 * timeline records it. If it happens where the player is, the narrator is told to
 * show it (around the player, not at them). Nobody's plan is about pushing the
 * player into anything.
 */
import type Anthropic from "@anthropic-ai/sdk";
import { BG_MODEL, EFFORT } from "./config.js";
import { firstJsonObject } from "./planner.js";
import { addMemory, docParts, type Person } from "./people.js";
import { addTimeline, parseWhen, whenLong } from "./timeline.js";
import type { GameState } from "./state.js";
import type { World } from "./world.js";

export interface ScheduleStep {
  at: number;
  what: string;
  /** a location document they go to for this, if any */
  where?: string;
  done?: boolean;
  /** told the narrator once that this person has somewhere to be */
  warned?: boolean;
}
export interface Schedule {
  goal: string;
  steps: ScheduleStep[];
  /** turn it was planned, and how long their memory was then */
  planned: number;
  mem: number;
}

const PLANS_PER_TURN = 2;
const now = (s: GameState) => s.clock.day * 1440 + s.clock.minute;
const memLines = (raw: string) => (docParts(raw).parts.memory ?? "").split("\n").filter((l) => l.trim()).length;

/** Who should have a plan now: met, here, or heard of the player; no plan yet, a finished plan, or new memories since. */
export function needsPlan(state: GameState, world: World): Person[] {
  const scheds = state.sim.schedules ?? {};
  const here = state.player.location;
  const out: Array<{ p: Person; score: number }> = [];
  for (const p of Object.values(state.sim.people ?? {})) {
    if (p.dead) continue;
    const raw = world.read(p.id);
    if (!raw) continue;
    const mem = memLines(raw);
    const relevant = p.met || !!p.knowsPlayer || p.location === here || mem > 0;
    if (!relevant) continue;
    const s = scheds[p.id];
    const open = s?.steps.filter((x) => !x.done) ?? [];
    const stale = !s || !open.length || (mem >= s.mem + 2 && state.turn - s.planned >= 3);
    if (!stale) continue;
    out.push({ p, score: (p.location === here ? 2 : 0) + (p.met ? 1 : 0) + (s ? 0 : 1) });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, PLANS_PER_TURN).map((x) => x.p);
}

const SYSTEM = `You plan the next day or so of ONE character's life in a text RPG set in 2100 (Saltgrave, a dry coastal city; Minds run infrastructure; money is cycles; people have familiars). The player is not the centre of this person's life. Plan what THEY do, from their own wants, fears, job, secrets and what they remember or have heard. Rules:
- 2-5 steps over roughly the next 6-30 game hours, in time order, each a concrete thing they do (work a shift, sleep, eat, an errand, a meeting, a move on something they want, covering their tracks, asking someone a question).
- If they've learned something about the player, they may react in THEIR interest (worry, report it, ask around, hide something, warn a friend), consistent with what they fear and hide. They never come looking for the player to offer jobs, quests or help.
- Ordinary life counts: most steps are mundane. One step may move something they care about forward.
- "where": one of the listed location paths if they go somewhere for it, else null (they stay put or it doesn't matter).
- Never contradict their document or memory. Never invent facts about the player.
- 2100 words: familiars and lenses, not phones or screens; messages, not texts or emails; cycles on an account, never cash or paper money.
Output ONLY JSON: {"goal": "what they're after in the next day, a few words", "steps": [{"when": "Day 2 07:00", "what": "one short sentence, third person, with their name", "where": "locations/...md" or null}]}`;

export async function planSchedule(client: Pick<Anthropic, "messages">, world: World, state: GameState, p: Person): Promise<Schedule | null> {
  const raw = world.read(p.id);
  if (!raw) return null;
  const places = world.ls("locations/").slice(0, 60).map((path) => `- ${path}: ${(world.read(path) ?? "").match(/^name:\s*(.+)$/m)?.[1] ?? ""}`).join("\n");
  const canon = (state.sim.canon ?? []).filter((c) => c.fact.toLowerCase().includes(p.name.split(/\s+/).at(-1)!.toLowerCase())).slice(-8).map((c) => `- ${c.fact}`).join("\n");
  const content = `NOW: ${whenLong(now(state))}\n\nTHEIR DOCUMENT (${p.id}; currently at ${p.location ?? "unknown"}):\n${raw.slice(0, 4000)}\n\nFACTS ABOUT THEM:\n${canon || "(none)"}\n\nPLACES:\n${places}`;
  const r = await client.messages.create({
    model: BG_MODEL,
    max_tokens: 3000, // reasoning models spend part of this before answering
    ...(EFFORT === "none" ? {} : { output_config: { effort: "low" as const } }),
    system: SYSTEM,
    messages: [{ role: "user", content }],
  }, { timeout: 30_000, maxRetries: 1 });
  const text = r.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  return parseSchedule(firstJsonObject(text), state, world, memLines(raw));
}

/** Validate a planned schedule: times in the future and in order, real places, short text. */
export function parseSchedule(d: Record<string, unknown>, state: GameState, world: World, mem: number): Schedule | null {
  const n = now(state);
  const steps: ScheduleStep[] = [];
  for (const x of Array.isArray(d.steps) ? d.steps.slice(0, 5) : []) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    if (typeof o.what !== "string" || !o.what.trim()) continue;
    let at = parseWhen(String(o.when ?? ""), n);
    if (at === null) continue;
    if (at <= n) at += 1440; // a time of day already past means tomorrow
    if (at - n > 3 * 1440) continue;
    const where = typeof o.where === "string" && /^locations\/.+\.md$/.test(o.where) && world.exists(o.where) ? world.canon(o.where) : undefined;
    steps.push({ at, what: o.what.replace(/\s+/g, " ").trim().slice(0, 200), ...(where ? { where } : {}) });
  }
  if (!steps.length) return null;
  steps.sort((a, b) => a.at - b.at);
  return { goal: String(d.goal ?? "").slice(0, 120), steps, planned: state.turn, mem };
}

/** Point a person's document at a new place (front matter location:, or a bare Location: line). */
export function setLocation(world: World, id: string, path: string): void {
  const raw = world.read(id);
  if (raw === null) return;
  let next: string;
  if (/^---\n[\s\S]*?\n---/.test(raw)) {
    next = /^---\n[\s\S]*?^location:.*$/m.test(raw) ? raw.replace(/^(---\n[\s\S]*?)^location:.*$/m, `$1location: ${path}`) : raw.replace(/^---\n/, `---\nlocation: ${path}\n`);
  } else if (/^location:.*$/im.test(raw)) next = raw.replace(/^location:.*$/im, `Location: ${path}`);
  else next = `---\nlocation: ${path}\n---\n${raw}`;
  if (next !== raw) world.write(id, next);
}

/**
 * Run every step whose time has come. Returns notes for the narrator: things
 * happening where the player is, and people in the scene who have somewhere to be.
 */
export function tickSchedules(state: GameState, world: World, inScene: Set<string>): string[] {
  const n = now(state);
  const here = state.player.location;
  const reg = state.sim.people ?? {};
  const notes: string[] = [];
  for (const [id, sched] of Object.entries(state.sim.schedules ?? {})) {
    const p = reg[id];
    if (!p || p.dead) {
      delete state.sim.schedules![id];
      continue;
    }
    for (const step of sched.steps) {
      if (step.done || step.at > n) continue;
      const leaving = !!step.where && step.where !== p.location;
      // mid-conversation with the player: they don't vanish; the narrator is told they have somewhere to be
      if (leaving && inScene.has(id) && p.location === here) {
        if (n - step.at < 90) {
          if (!step.warned) {
            notes.push(`${p.known ? p.name : p.descriptor} has somewhere to be (${step.what}). They may say so and go when the moment allows; the player can keep them only by giving them a reason.`);
            step.warned = true;
          }
          continue;
        }
      }
      step.done = true;
      const who = p.known ? p.name : p.descriptor;
      addMemory(world, id, `[${whenLong(step.at)}] (did) ${step.what}`, state);
      if (leaving) {
        setLocation(world, id, step.where!);
        p.location = step.where;
      }
      const at = step.where ?? p.location;
      addTimeline(state, step.at, step.what, { hidden: at !== here });
      if (at === here) notes.push(`HAPPENING HERE (${who}'s own business, not aimed at the player): ${step.what}. Show it in passing if it fits the moment.`);
      else if (leaving && inScene.has(id)) notes.push(`${who} goes now, on their own business (${step.what}): show them leave this turn.`);
    }
    sched.steps = sched.steps.filter((x) => !x.done || n - x.at < 1440).slice(-8);
  }
  return notes;
}

/** For CAST: what this person is doing now / next. */
export function nextStep(state: GameState, id: string): string {
  const s = state.sim.schedules?.[id];
  const step = s?.steps.find((x) => !x.done);
  if (!s || !step) return "";
  return `${s.goal ? `after: ${s.goal}; ` : ""}next (their plan, not fixed): ${step.what} at ${whenLong(step.at)}`;
}
