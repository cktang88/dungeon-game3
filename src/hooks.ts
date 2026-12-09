/**
 * Hooks: the open questions and promises the story has raised.
 *
 * Playtests kept setting up strong hooks ("your intake record has been amended",
 * "I'll be on the floor if you need me", a director who might have insiders) and
 * then never coming back to them: a hook lived only in prose, and a long
 * transcript buries it. Now the narrator declares, in decide(), each hook it
 * raises (opened), each it moves (touched) and each it answers (closed). Code
 * keeps the list, shows the open ones every turn oldest-first, flags the ones
 * that have gone quiet, and sends back a decision that keeps ignoring one that
 * has been quiet far too long. Every change is a recorded op (src/story.ts), so
 * the list is rebuilt from the story log like everything else.
 */
import { addCanon, type GameState } from "./state.js";
import { record, replayingDo } from "./story.js";

export interface Hook {
  /** short id shown to the narrator: "H3" */
  id: string;
  /** the open question or promise, in a few words */
  q: string;
  /** turn opened, and turn last moved */
  opened: number;
  last: number;
  closed?: { t: number; answer: string };
}

/** Quiet this many turns: flagged to come back soon. */
export const QUIET_TURNS = 6;
/** Quiet this many turns: a decision that doesn't bring one back is sent back. */
export const DEAD_TURNS = 12;
const MAX_OPEN = 12;
/** exported for tests */
export const MAX_OPEN_FOR_TEST = MAX_OPEN;

const STOP = new Set(["that", "this", "with", "from", "into", "they", "their", "them", "were", "have", "been", "when", "then", "than", "what", "player", "your", "about", "after", "before", "says", "said", "there", "still", "just", "will", "would", "whether", "where", "which", "does", "who", "why", "how"]);
const words = (t: string) => new Set((t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length >= 4 && !STOP.has(w)));
/**
 * How alike two tellings of a hook are: shared words over the LARGER set, and at
 * least two shared. "the debt" alone is not "who holds the courier's debt to Marrow".
 */
export const hookSimilarity = (a: string, b: string) => {
  const A = words(a);
  const B = words(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n < 2 ? 0 : n / Math.max(A.size, B.size);
};
const SAME_AT = 0.5;

export const openHooks = (s: GameState): Hook[] => (s.sim.hooks ?? []).filter((h) => !h.closed);

/** The open hook a reference names: its id ("H3", "H3: ..."), or most of its words. */
export function findHook(s: GameState, ref: string): Hook | null {
  const r = String(ref ?? "").trim();
  if (!r) return null;
  const open = openHooks(s);
  const id = /^\s*(H\d+)\b/i.exec(r)?.[1]?.toUpperCase();
  if (id) return open.find((h) => h.id === id) ?? null;
  let best: Hook | null = null;
  let score = 0;
  for (const h of open) {
    const o = hookSimilarity(h.q, r);
    if (o > score) [best, score] = [h, o];
  }
  return score >= SAME_AT ? best : null;
}

/** Open a hook (already open under other words: it counts as moved). Returns its id. */
export function openHook(s: GameState, q: string): string | null {
  record(s, "hook.open", [q]);
  const text = String(q ?? "").replace(/\s+/g, " ").trim().slice(0, 160);
  if (text.length < 4) return null;
  const same = findHook(s, text);
  if (same) {
    same.last = s.turn;
    return same.id;
  }
  const all = (s.sim.hooks ??= []);
  const n = all.reduce((m, h) => Math.max(m, Number(h.id.slice(1)) || 0), 0) + 1;
  all.push({ id: `H${n}`, q: text, opened: s.turn, last: s.turn });
  // too many open: the quietest are left behind (the record says so; never silently)
  const open = openHooks(s);
  if (open.length > MAX_OPEN) for (const h of [...open].sort((a, b) => a.last - b.last || a.opened - b.opened).slice(0, open.length - MAX_OPEN)) h.closed = { t: s.turn, answer: "(left behind: too many open)" };
  // closed hooks age out of state (the log keeps them); an open hook is never dropped
  if (all.length > 60) {
    const closed = all.filter((h) => h.closed).sort((a, b) => a.closed!.t - b.closed!.t);
    const drop = new Set(closed.slice(0, all.length - 60));
    s.sim.hooks = all.filter((h) => !drop.has(h));
  }
  return `H${n}`;
}

/** The story moved a hook this turn. */
export function touchHook(s: GameState, ref: string): boolean {
  record(s, "hook.touch", [ref]);
  const h = findHook(s, ref);
  if (h) h.last = s.turn;
  return !!h;
}

/** The story answered a hook on-screen; the answer becomes a fact on record. */
export function closeHook(s: GameState, ref: string, answer: string): boolean {
  record(s, "hook.close", [ref, answer]);
  const h = findHook(s, ref);
  const a = String(answer ?? "").replace(/\s+/g, " ").trim();
  if (!h || !a) return false;
  h.closed = { t: s.turn, answer: a.slice(0, 200) };
  // part of this op: replaying hook.close re-makes the fact, so it isn't recorded twice
  replayingDo(() => addCanon(s, `${h.q}: ${a}`));
  return true;
}

export interface HookMoves {
  opened: string[];
  touched: string[];
  closed: Array<{ hook: string; answer: string }>;
}

/** Open hooks quiet for at least `turns`, quietest first. */
export const quietHooks = (s: GameState, turns = QUIET_TURNS) => openHooks(s).filter((h) => s.turn - h.last >= turns).sort((a, b) => a.last - b.last);

/** What a decision's hook moves must fix before it can be accepted. */
export function checkHooks(m: HookMoves, s: GameState, action: boolean): string[] {
  const errs: string[] = [];
  for (const c of m.closed) {
    if (!findHook(s, c.hook)) errs.push(`hooks_closed: "${c.hook}" isn't an open hook. Use an id from OPEN HOOKS.`);
    else if (!String(c.answer ?? "").trim()) errs.push(`hooks_closed: "${c.hook}" needs the answer the player now has.`);
  }
  // a hook quiet for DEAD_TURNS comes back: someone raises it, a consequence lands, it's answered or dropped on-screen
  const dead = quietHooks(s, DEAD_TURNS);
  if (action && dead.length) {
    // re-raising it (hooks_opened in other words) counts as bringing it back, as openHook treats it
    const moved = new Set([...m.touched, ...m.opened, ...m.closed.map((c) => c.hook)].map((r) => findHook(s, r)?.id).filter(Boolean));
    if (!dead.some((h) => moved.has(h.id))) errs.push(`hooks: ${dead[0].id} "${dead[0].q}" has been quiet for ${s.turn - dead[0].last} turns. Bring it back into this turn (someone raises it, a consequence of it lands, the world moves on it) and list it in hooks_touched, or close it on-screen.`);
  }
  return errs;
}

/** Commit a decision's hook moves. Returns a line for the narrator ("opened H7: ..."). */
export function commitHooks(m: HookMoves, s: GameState): string {
  const out: string[] = [];
  for (const c of m.closed) {
    const id = findHook(s, c.hook)?.id;
    if (closeHook(s, c.hook, c.answer)) out.push(`closed ${id}`);
  }
  for (const r of m.touched) touchHook(s, r);
  for (const q of m.opened.slice(0, 3)) {
    const id = openHook(s, q);
    if (id) out.push(`open ${id}`);
  }
  return out.length ? `Hooks: ${out.join(", ")}.` : "";
}

/** The OPEN HOOKS block: oldest first, quiet ones flagged. */
export function hooksBlock(s: GameState, maxChars = 1200): string {
  const open = [...openHooks(s)].sort((a, b) => a.opened - b.opened);
  if (!open.length) return "";
  const lines: string[] = [];
  let budget = maxChars;
  for (const h of open) {
    const quiet = s.turn - h.last;
    const line = `- ${h.id}: ${h.q}${quiet >= DEAD_TURNS ? ` (quiet ${quiet} turns: bring it back NOW)` : quiet >= QUIET_TURNS ? ` (quiet ${quiet} turns: bring it back soon)` : ""}`;
    if ((budget -= line.length) < 0) break;
    lines.push(line);
  }
  return `OPEN HOOKS (questions and promises the story raised and hasn't answered; none may silently vanish. When the scene allows, bring a quiet one back: someone raises it, a consequence lands, the world moves on it. Answer one only on-screen, and only when it's earned. In decide(): list new ones in hooks_opened, ones this turn moves in hooks_touched, answered ones in hooks_closed):\n${lines.join("\n")}`;
}

/** The premise's own question, open from the start. */
export function seedHooks(s: GameState): void {
  if ((s.sim.hooks ?? []).length) return;
  openHook(s, "what happened in the 72 hours removed from the player's memory, and who had them removed");
}
