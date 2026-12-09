/**
 * The story log: the one source of truth for what has happened.
 *
 * Every turn is appended once, never edited: the player's words, the narration,
 * the turn's decision, and every change it made to the story record (a time
 * booked, a fact recorded, a thread opened...). Those changes are stored as the
 * INPUTS of the functions that made them ("ops"), so everything derived from the
 * story (timeline, facts, threads, recent decisions, where the player stands) is
 * just the ops replayed in order: deterministic, and rebuildable from the log at
 * any time (src/replay.ts). The conversation the narrator re-reads comes from here
 * too, and the whole log is full-text searchable.
 *
 * Derived state still lives in GameState (code needs it every turn), but it is a
 * cache: nothing may change it except a recorded op.
 */
import type { GameState } from "./state.js";
import type { World } from "./world.js";

/** One recorded change: which mutator, the turn it ran on, and its arguments. */
export interface Op {
  op: string;
  t: number;
  a: unknown[];
}

export interface StoryTurn {
  turn: number;
  /** game minutes when the turn began and ended */
  start: number;
  end: number;
  loc: string;
  player: string;
  dm: string;
  /** the accepted decide() input, if any */
  decision: unknown;
  ops: Op[];
}

let replaying = 0;
/** Run fn without recording (replay applies ops that are already in the log). */
export function replayingDo<T>(fn: () => T): T {
  replaying++;
  try {
    return fn();
  } finally {
    replaying--;
  }
}

/**
 * Record a change to the story record. Every mutator of derived story state calls
 * this with its own arguments; the op is held in state until the turn is logged.
 */
export function record(state: GameState, op: string, args: unknown[]): void {
  if (replaying) return;
  (state.sim.ops ??= []).push({ op, t: state.turn, a: JSON.parse(JSON.stringify(args)) });
}

function ensure(world: World): void {
  world.db.exec(`
    create table if not exists story(
      turn integer primary key, start integer not null, "end" integer not null, loc text not null default '',
      player text not null default '', dm text not null default '', decision text, ops text not null default '[]');
    create virtual table if not exists story_fts using fts5(turn unindexed, player, dm, tokenize = 'porter unicode61');
  `);
}

const at = (s: GameState) => s.clock.day * 1440 + s.clock.minute;
const ROWID_OFFSET = 10;

/**
 * Append a turn to the log, with the ops recorded since the last append. A turn
 * number already logged (a retried turn, a migration) is replaced, so the log
 * always reads as the story as played.
 */
export function logTurn(world: World, state: GameState, t: { turn: number; start: number; end?: number; loc?: string; player: string; dm: string; decision?: unknown }): void {
  ensure(world);
  const ops = state.sim.ops ?? [];
  const row = [t.turn, t.start, t.end ?? at(state), t.loc ?? state.player.location ?? "", t.player, t.dm, t.decision === undefined ? null : JSON.stringify(t.decision), JSON.stringify(ops)];
  world.db.exec("savepoint story");
  try {
    world.db.prepare(`insert into story(turn, start, "end", loc, player, dm, decision, ops) values (?, ?, ?, ?, ?, ?, ?, ?)
      on conflict(turn) do update set start = excluded.start, "end" = excluded."end", loc = excluded.loc, player = excluded.player, dm = excluded.dm, decision = excluded.decision, ops = excluded.ops`).run(...(row as [number, number, number, string, string, string, string | null, string]));
    // the index row is keyed by rowid (turn + ROWID_OFFSET, positive): replacing it is a lookup, not a scan
    world.db.prepare("delete from story_fts where rowid = ?").run(t.turn + ROWID_OFFSET);
    world.db.prepare("insert into story_fts(rowid, turn, player, dm) values (?, ?, ?, ?)").run(t.turn + ROWID_OFFSET, t.turn, t.player, t.dm);
    world.db.exec("release story");
  } catch (e) {
    world.db.exec("rollback to story");
    world.db.exec("release story");
    throw e;
  }
  state.sim.ops = [];
}

const parse = (r: Record<string, unknown>): StoryTurn => ({
  turn: Number(r.turn),
  start: Number(r.start),
  end: Number(r.end),
  loc: String(r.loc ?? ""),
  player: String(r.player ?? ""),
  dm: String(r.dm ?? ""),
  decision: r.decision ? safeJson(String(r.decision)) : undefined,
  ops: (safeJson(String(r.ops ?? "[]")) as Op[] | null) ?? [],
});
function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

/** Every logged turn, oldest first (optionally only turns in [from, to]). */
export function storyTurns(world: World, from = -Infinity, to = Infinity): StoryTurn[] {
  ensure(world);
  const lo = Number.isFinite(from) ? from : -1e9;
  const hi = Number.isFinite(to) ? to : 1e9;
  return (world.db.prepare("select * from story where turn between ? and ? order by turn").all(lo, hi) as Record<string, unknown>[]).map(parse);
}

/**
 * The most recent played turns (player words and narration only), oldest first,
 * within a character budget: what the narrator re-reads as the conversation.
 */
export function recentTurns(world: World, maxChars: number): StoryTurn[] {
  ensure(world);
  const out: StoryTurn[] = [];
  let budget = maxChars;
  for (const r of world.db.prepare("select * from story where turn >= 0 and (player != '' or dm != '') order by turn desc").iterate() as Iterable<Record<string, unknown>>) {
    const t = parse(r);
    budget -= t.player.length + t.dm.length;
    if (budget < 0 && out.length) break;
    out.push(t);
  }
  return out.reverse();
}

/** Just the narration of every played turn, oldest first (cheap: no ops, no decisions). */
export function narrations(world: World): Array<{ t: number; dm: string }> {
  ensure(world);
  return (world.db.prepare("select turn, dm from story where turn >= 0 and dm != '' order by turn").all() as Array<{ turn: number; dm: string }>).map((r) => ({ t: Number(r.turn), dm: String(r.dm) }));
}

/** Full-text search over everything said and narrated: best matches first. */
export function searchStory(world: World, query: string, limit = 8): Array<{ turn: number; snippet: string }> {
  ensure(world);
  const terms = (String(query ?? "").toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).slice(0, 12);
  if (!terms.length) return [];
  const q = terms.map((w) => `"${w}"`).join(" OR ");
  try {
    return (world.db.prepare("select turn, snippet(story_fts, -1, '[', ']', '…', 16) as snippet from story_fts where story_fts match ? order by rank limit ?").all(q, limit) as Array<{ turn: number; snippet: string }>).map((r) => ({ turn: Number(r.turn), snippet: String(r.snippet) }));
  } catch {
    return [];
  }
}

export function storyCount(world: World): number {
  ensure(world);
  return Number((world.db.prepare("select count(*) as n from story").get() as { n: number }).n);
}
