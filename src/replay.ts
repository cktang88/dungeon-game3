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
  // a pre-log save's story state, exactly as it was (migration): never re-derived, so nothing in it collapses
  snapshot: (s, a) => {
    const v = JSON.parse(JSON.stringify(a[0] ?? {})) as Partial<GameState["sim"]>;
    for (const k of ["canon", "chronicle", "timeline", "beats", "hooks"] as const) if (Array.isArray(v[k])) (s.sim as unknown as Record<string, unknown>)[k] = v[k];
    if (v.spot) s.sim.spot = v.spot;
  },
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
  // only turns this state has reached: a row logged just before a crash (state not yet saved) is replayed when the turn is
  const rows = storyTurns(world, -Infinity, turn - 1);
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
  const has = ["canon", "chronicle", "timeline", "beats", "hooks"].some((k) => ((sim as unknown as Record<string, unknown>)[k] as unknown[] | undefined)?.length) || !!sim.spot;
  const history = s.history ?? [];
  const pending = sim.ops ?? [];
  if (!has && !history.length && !pending.length) return false;
  // the base row: the save's story state as one snapshot (exact), then the ops it was holding
  const snapshot: Op = { op: "snapshot", t: -1, a: [{ canon: sim.canon ?? [], chronicle: sim.chronicle ?? [], timeline: sim.timeline ?? [], beats: sim.beats ?? [], hooks: sim.hooks ?? [], ...(sim.spot ? { spot: sim.spot } : {}) }] };
  // all or nothing: a crash part-way leaves no rows, so the migration runs again next time
  world.db.exec("savepoint migrate");
  try {
    sim.ops = [...(has ? [snapshot] : []), ...pending];
    logTurn(world, s, { turn: -1, start: -1, end: -1, loc: "", player: "", dm: "" });
    for (const h of history) {
      sim.ops = [];
      // the old history numbered a turn after it ended; the log numbers it by the turn its changes ran on
      logTurn(world, s, { turn: h.t - 1, start: -1, end: -1, loc: "", player: h.player, dm: h.dm });
    }
    world.db.exec("release migrate");
  } catch (e) {
    world.db.exec("rollback to migrate");
    world.db.exec("release migrate");
    sim.ops = pending;
    throw e;
  }
  sim.ops = [];
  delete s.history;
  return true;
}

/** The derived story state as documents in the world store. */
export function writeViews(s: GameState, world: World): void {
  const head = (title: string) => `---\ntype: story-view\nname: ${title}\n---\n# ${title}\n(Generated from the story log every turn: don't edit; it will be overwritten.)\n\n`;
  const now = s.clock.day * 1440 + s.clock.minute;
  // nothing here depends on the clock, so the document only changes when the record does
  const tl = (s.sim.timeline ?? []).map((e) => `- ${whenEntry(e)}: ${e.what}${e.hidden ? " (hidden from the player)" : ""} [T${e.t}]`);
  const facts = (s.sim.canon ?? []).map((c) => `- ${c.fact} [T${c.t}]`);
  const open = openHooks(s).map((h) => `- ${h.id}: ${h.q} (opened T${h.opened}, last moved T${h.last})`);
  const closed = (s.sim.hooks ?? []).filter((h) => h.closed).map((h) => `- ${h.id}: ${h.q} → ${h.closed!.answer} [T${h.closed!.t}]`);
  const put = (path: string, body: string) => {
    if (world.read(path) !== body) world.write(path, body);
  };
  put("story/timeline.md", `${head("Timeline")}${tl.join("\n") || "(nothing yet)"}\n`);
  put("story/facts.md", `${head("Facts on record")}${facts.join("\n") || "(nothing yet)"}\n`);
  put("story/hooks.md", `${head("Hooks")}## Open\n${open.join("\n") || "(none)"}\n\n## Answered\n${closed.join("\n") || "(none)"}\n`);
}
