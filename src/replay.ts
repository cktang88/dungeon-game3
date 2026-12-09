/**
 * Everything derived from the story log (src/story.ts): rebuild it, migrate old
 * saves into the log, and write the readable views.
 *
 * - rebuild(): clear the derived story state and replay every logged op, in order,
 *   through the same functions that made it. Deterministic: the result is what
 *   play produced. A bug in a derivation is fixed by fixing the function and
 *   rebuilding; no save surgery.
 * - migrateToLog(): a save from before the log has its story state and verbatim
 *   conversation in GameState. It is moved into the log once (as a base row of
 *   ops plus one row per remembered turn), so from then on the log is the truth.
 * - writeViews(): the derived state as markdown documents in the world store
 *   (story/timeline.md, story/facts.md, story/hooks.md), so they are searchable
 *   like every other document and readable by a person. Regenerated, never edited.
 */
import { pushBeat, setSpot } from "./beat.js";
import { closeHook, openHook, openHooks, touchHook } from "./hooks.js";
import { addCanon, addChronicle, retireCanon, type GameState } from "./state.js";
import { logTurn, replayingDo, storyCount, storyTurns, type Op } from "./story.js";
import { addTimeline, whenEntry, whenLong } from "./timeline.js";
import type { World } from "./world.js";

/** Every recorded op, by name: the mutator that made it, called with the same arguments. */
const OPS: Record<string, (s: GameState, a: unknown[]) => void> = {
  canon: (s, a) => void addCanon(s, String(a[0] ?? "")),
  retire: (s, a) => void retireCanon(s, String(a[0] ?? "")),
  chron: (s, a) => addChronicle(s, String(a[0] ?? "")),
  time: (s, a) => void addTimeline(s, Number(a[0]), String(a[1] ?? ""), (a[2] ?? {}) as { hidden?: boolean; approx?: boolean }),
  beat: (s, a) => pushBeat(s, a[0] as { changes: string; outcome: string; progress?: string }),
  spot: (s, a) => setSpot(s, String(a[0] ?? ""), String(a[1] ?? "")),
  "hook.open": (s, a) => void openHook(s, String(a[0] ?? "")),
  "hook.touch": (s, a) => void touchHook(s, String(a[0] ?? "")),
  "hook.close": (s, a) => void closeHook(s, String(a[0] ?? ""), String(a[1] ?? "")),
  // a person's memory lives in their document (which the narrator's code also edits): logged for the record, never replayed into it
  memory: () => {},
};
export const OP_NAMES = Object.keys(OPS);

/** The derived story state, emptied (what rebuild() starts from). */
function resetDerived(s: GameState): void {
  Object.assign(s.sim, { canon: [], chronicle: [], timeline: [], beats: [], hooks: [] });
  delete s.sim.spot;
}

/** Apply ops without recording them again. Unknown ops are counted, never fatal. */
function apply(s: GameState, ops: Op[]): number {
  let unknown = 0;
  replayingDo(() => {
    for (const o of ops) {
      const f = OPS[o.op];
      if (!f) {
        unknown++;
        continue;
      }
      s.turn = o.t;
      try {
        f(s, o.a);
      } catch {
        unknown++;
      }
    }
  });
  return unknown;
}

/**
 * Rebuild all derived story state from the log (plus ops recorded since the last
 * logged turn). Returns counts for reporting.
 */
export function rebuild(s: GameState, world: World): { turns: number; ops: number; skipped: number } {
  const turn = s.turn;
  const pending = s.sim.ops ?? [];
  const rows = storyTurns(world);
  resetDerived(s);
  let n = 0;
  let skipped = 0;
  for (const r of rows) {
    skipped += apply(s, r.ops);
    n += r.ops.length;
  }
  skipped += apply(s, pending);
  s.turn = turn;
  s.sim.ops = pending;
  return { turns: rows.length, ops: n + pending.length, skipped };
}

/**
 * Move a pre-log save into the log, once: its derived story state becomes a base
 * row of ops (turn -1) and its remembered conversation becomes one row per turn.
 * A no-op when the log already has rows. Returns whether anything was migrated.
 */
export function migrateToLog(s: GameState, world: World): boolean {
  if (storyCount(world) > 0) return false;
  const sim = s.sim;
  const ops: Op[] = [
    ...(sim.chronicle ?? []).map((c) => ({ op: "chron", t: c.t, a: [c.text] })),
    ...(sim.canon ?? []).map((c) => ({ op: "canon", t: c.t, a: [c.fact] })),
    ...(sim.timeline ?? []).map((e) => ({ op: "time", t: e.t, a: [e.at, e.what, { ...(e.hidden ? { hidden: true } : {}), ...(e.approx ? { approx: true } : {}) }] })),
    ...(sim.beats ?? []).map((b) => ({ op: "beat", t: b.t, a: [{ changes: b.changes, outcome: b.outcome, ...(b.progress !== undefined ? { progress: b.progress } : {}) }] })),
    ...(sim.spot ? [{ op: "spot", t: sim.spot.t, a: [sim.spot.loc, sim.spot.at] }] : []),
  ];
  const history = s.history ?? [];
  if (!ops.length && !history.length && !(sim.ops ?? []).length) return false;
  const turn = s.turn;
  const pending = sim.ops ?? [];
  const nowAt = s.clock.day * 1440 + s.clock.minute;
  // the base row: everything the save already knew, then any ops it was holding
  sim.ops = [...ops, ...pending];
  logTurn(world, s, { turn: -1, start: nowAt, player: "", dm: "" });
  for (const h of history) {
    sim.ops = [];
    logTurn(world, s, { turn: h.t, start: nowAt, player: h.player, dm: h.dm });
  }
  sim.ops = [];
  s.turn = turn;
  delete s.history;
  return true;
}

/** The derived story state as documents in the world store. */
export function writeViews(s: GameState, world: World): void {
  const head = (title: string) => `---\ntype: story-view\nname: ${title}\n---\n# ${title}\n(Generated from the story log every turn: don't edit; it will be overwritten.)\n\n`;
  const now = s.clock.day * 1440 + s.clock.minute;
  const tl = (s.sim.timeline ?? []).map((e) => `- ${whenEntry(e)}${e.at > now ? " (upcoming)" : ""}: ${e.what}${e.hidden ? " (hidden from the player)" : ""} [T${e.t}]`);
  const facts = (s.sim.canon ?? []).map((c) => `- ${c.fact} [T${c.t}]`);
  const open = openHooks(s).map((h) => `- ${h.id}: ${h.q} (opened T${h.opened}, last moved T${h.last})`);
  const closed = (s.sim.hooks ?? []).filter((h) => h.closed).map((h) => `- ${h.id}: ${h.q} → ${h.closed!.answer} [T${h.closed!.t}]`);
  const put = (path: string, body: string) => {
    if (world.read(path) !== body) world.write(path, body);
  };
  put("story/timeline.md", `${head("Timeline")}Now: ${whenLong(now)}\n\n${tl.join("\n") || "(nothing yet)"}\n`);
  put("story/facts.md", `${head("Facts on record")}${facts.join("\n") || "(nothing yet)"}\n`);
  put("story/hooks.md", `${head("Hooks")}## Open\n${open.join("\n") || "(none)"}\n\n## Answered\n${closed.join("\n") || "(none)"}\n`);
}
