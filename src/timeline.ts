/**
 * The timeline: every event the story has put a time on, in order.
 *
 * Invented timestamps drifted ("lodged at intake eleven days ago" when intake
 * was three nights ago; "before the request" for something after it), because
 * times lived only in prose. Now each timed event the narration establishes is
 * booked here as an absolute game minute (by the ledger, from the narration's
 * own words), the narrator sees the relevant ones IN ORDER every turn, and a
 * re-timed event is caught and corrected.
 */
import { weekday, type GameState } from "./state.js";
import { record } from "./story.js";

export interface TimelineEntry {
  /** absolute game minute: day * 1440 + minute of day (days before Day 1 are <= 0) */
  at: number;
  what: string;
  /** off-screen or secret: the narrator may know it, the player hasn't learned it */
  hidden?: boolean;
  /** turn it was booked */
  t: number;
  /** only the day is known (no clock time was stated): never show an invented hour */
  approx?: boolean;
}

export const TIMELINE_MAX = 150;
const now = (s: GameState) => s.clock.day * 1440 + s.clock.minute;

/** "Day -2 (Friday)" for an entry whose hour was never stated. */
export function whenEntry(e: { at: number; approx?: boolean }): string {
  return e.approx ? `${whenLong(e.at).replace(/, \d\d:\d\d$/, "")} (hour not stated)` : whenLong(e.at);
}

/** "Day -1 (Sunday), 03:10" — negative days are before the night the game opens. */
export function whenLong(at: number): string {
  const day = Math.floor(at / 1440);
  const m = ((at % 1440) + 1440) % 1440;
  return `Day ${day} (${weekday(day)}), ${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

const NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fourteen: 14, twenty: 20, thirty: 30 };
const num = (w: string) => (/^\d+$/.test(w) ? Number(w) : NUM[w.toLowerCase()]);
const DAY_WORDS = Object.keys(NUM).join("|");

/**
 * Read a time the ledger wrote, against the clock now:
 * "Day 2 00:19", "Day -1 03:10", "00:19" (today, or the day before if that's
 * still ahead), "yesterday 14:00", "3 days ago", "three nights ago 03:10",
 * "40 minutes ago", "2 hours ago". Returns an absolute minute, or null.
 */
export function parseWhen(text: string, nowAt: number): number | null {
  return parseWhenX(text, nowAt)?.at ?? null;
}

/** parseWhen, plus whether only the day (not the hour) was stated. */
export function parseWhenX(text: string, nowAt: number): { at: number; approx: boolean } | null {
  const r = parseWhenRaw(text, nowAt);
  if (r === null) return null;
  const hasClock = /\b\d{1,2}[:.]\d{2}\b/.test(text) || /\b(minutes?|mins?|hours?)\s+(ago|back|earlier|before)\b/i.test(text);
  return { at: r, approx: !hasClock };
}

function parseWhenRaw(text: string, nowAt: number): number | null {
  const t = String(text ?? "").toLowerCase().trim();
  if (!t) return null;
  const hm = /\b(\d{1,2})[:.](\d{2})\b/.exec(t);
  const tod = hm && Number(hm[1]) < 24 && Number(hm[2]) < 60 ? Number(hm[1]) * 60 + Number(hm[2]) : null;
  const today = Math.floor(nowAt / 1440);
  const d = /\bday\s*(-?\d+)\b/.exec(t);
  if (d) return Number(d[1]) * 1440 + (tod ?? 12 * 60);
  // "Friday 02:55", "last Friday", "next Monday": the nearest such day (past unless it says next/coming/this)
  const wd = /\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/.exec(t);
  if (wd) {
    const ahead = /\b(next|coming|this)\s+\w*day\b|\b(on|by|until)\s+\w*day\b/.test(t) && !/\blast\b/.test(t);
    for (let k = 0; k < 7; k++) {
      const day = ahead ? today + k : today - k;
      if (weekday(day).toLowerCase() === wd[1]) return day * 1440 + (tod ?? 12 * 60);
    }
  }
  const ago = new RegExp(`\\b(\\d+|${DAY_WORDS})\\s+(minutes?|mins?|hours?|days?|nights?|weeks?)\\s+(ago|back|earlier|before)\\b`).exec(t);
  if (ago) {
    const n = num(ago[1]);
    if (n === undefined) return null;
    const unit = ago[2];
    if (/^min/.test(unit)) return nowAt - n;
    if (/^hour/.test(unit)) return nowAt - n * 60;
    const days = /^week/.test(unit) ? n * 7 : n;
    // "three nights ago" with no clock time: that night, late
    return (today - days) * 1440 + (tod ?? (/^night/.test(unit) ? 23 * 60 : 12 * 60));
  }
  if (/\byesterday\b/.test(t)) return (today - 1) * 1440 + (tod ?? 12 * 60);
  if (/\btomorrow\b/.test(t)) return (today + 1) * 1440 + (tod ?? 12 * 60);
  if (tod !== null) {
    const at = today * 1440 + tod;
    return /\b(tonight|later|tomorrow|next|at\s+\d)/.test(t) && at < nowAt ? at + 1440 : at;
  }
  return null;
}

const words = (t: string) => new Set((t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length >= 4 && !STOP.has(w)));
const STOP = new Set(["that", "this", "with", "from", "into", "they", "their", "them", "were", "have", "been", "when", "then", "than", "what", "player", "player's", "your", "about", "after", "before", "said", "says"]);
/** The same event: most of the shorter telling's words, and at least two of them ("this query" alone isn't the 00:41 ticket query). */
export const sameEvent = (a: string, b: string, at = 0.7) => overlap(a, b) >= at && shared(a, b) >= 2;
const shared = (a: string, b: string) => {
  const B = words(b);
  let n = 0;
  for (const w of words(a)) if (B.has(w)) n++;
  return n;
};
const overlap = (a: string, b: string) => {
  const A = words(a);
  const B = words(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / Math.min(A.size, B.size);
};

/**
 * Book a timed event. Returns a correction when the story already put the same
 * event at a clearly different time (the newer telling slipped).
 */
/** The established entry this telling contradicts (the same event at a clearly different time), if any. */
export function timelineConflict(state: GameState, at: number, what: string, approx = false): TimelineEntry | null {
  const text = what.replace(/\s+/g, " ").trim();
  const same = (state.sim.timeline ?? []).find((e) => sameEvent(e.what, text));
  if (!same || Math.abs(same.at - at) <= 20) return null;
  if ((same.approx || approx) && Math.floor(same.at / 1440) === Math.floor(at / 1440)) return null;
  return same;
}

export function addTimeline(state: GameState, at: number, what: string, opts: { hidden?: boolean; approx?: boolean } = {}): string | null {
  record(state, "time", [at, what, opts]);
  const tl = (state.sim.timeline ??= []);
  const text = what.replace(/\s+/g, " ").trim().slice(0, 240);
  if (!text || !Number.isFinite(at)) return null;
  const same = tl.find((e) => sameEvent(e.what, text));
  if (same) {
    if (Math.abs(same.at - at) <= 20) return null; // the same event, the same time: already booked
    // a day-only telling ("three days ago") agrees with any time that day; a clock time sharpens a day-only entry
    if ((same.approx || opts.approx) && Math.floor(same.at / 1440) === Math.floor(at / 1440)) {
      if (same.approx && !opts.approx) Object.assign(same, { at: Math.round(at), approx: undefined });
      return null;
    }
    return `TIMELINE SLIP: "${text}" was put at ${whenLong(at)}, but the story already fixed it at ${whenLong(same.at)} ("${same.what}"). Keep the first time; if a character misremembers, let someone or the record correct it.`;
  }
  tl.push({ at: Math.round(at), what: text, ...(opts.hidden ? { hidden: true } : {}), ...(opts.approx ? { approx: true } : {}), t: state.turn });
  tl.sort((a, b) => a.at - b.at);
  if (tl.length > TIMELINE_MAX) tl.splice(0, tl.length - TIMELINE_MAX);
  return null;
}

/**
 * The TIMELINE block: the timed events this turn touches (shared words with the
 * action, the people here, the place) plus the most recent ones, shown in
 * chronological order with NOW marked, within a budget.
 */
export function timelineBlock(state: GameState, focus: string, maxChars = 1400): string {
  const tl = state.sim.timeline ?? [];
  if (!tl.length) return "";
  const f = focus;
  const n0 = now(state);
  // what the player just saw on-screen is in the conversation already: the block is for older, hidden and upcoming things
  const shown = (e: TimelineEntry) => e.hidden || e.at > n0 || e.t < state.turn - 4 || e.t === 0;
  const scored = tl.map((e, i) => ({ e, i, rel: shown(e) ? overlap(e.what, f) : -1 }));
  const pick = new Set<number>();
  let budget = maxChars;
  const take = (i: number) => {
    if (pick.has(i)) return;
    const len = tl[i].what.length + 40;
    if (budget - len < 0) return;
    budget -= len;
    pick.add(i);
  };
  for (const s of [...scored].filter((s) => s.rel > 0).sort((a, b) => b.rel - a.rel)) take(s.i);
  for (let i = tl.length - 1; i >= 0; i--) if (shown(tl[i])) take(i);
  const n = now(state);
  const lines: string[] = [];
  let marked = false;
  for (const i of [...pick].sort((a, b) => a - b)) {
    const e = tl[i];
    if (!marked && e.at > n) {
      lines.push(`- NOW: ${whenLong(n)}`);
      marked = true;
    }
    const ahead = e.at - n;
    const until = ahead > 0 ? `UPCOMING, in ${ahead >= 1440 ? `${Math.round(ahead / 144) / 10} days` : ahead >= 60 ? `${Math.round(ahead / 6) / 10} hours` : `${ahead} minutes`}: ` : "";
    lines.push(`- ${until}${whenEntry(e)}: ${e.what}${e.hidden ? " (the player doesn't know this)" : ""}`);
  }
  if (!marked) lines.push(`- NOW: ${whenLong(n)}`);
  return `TIMELINE (what happened when, in order; Day 1 is the night the player woke. Every time, date or "N days ago" anyone states must fit this. UPCOMING things haven't happened yet: nobody has missed them or done them. Never give an hour that isn't listed; "before"/"after" follow this order. Only put a time on something when it matters):\n${lines.join("\n")}`;
}

/**
 * Booked events whose time came in (from, to]: things the story said would happen
 * (a filing at 07:10, a shift change, a delivery). Each needs an owner when its time
 * comes, or it silently never happens.
 */
export function dueBetween(state: GameState, from: number, to: number, bookedBefore = state.turn): TimelineEntry[] {
  // only promises made on earlier turns: this turn's own bookings are what it narrated
  return (state.sim.timeline ?? []).filter((e) => !e.hidden && e.at > from && e.at <= to && e.t < bookedBefore);
}

/** The player's own backstory times, fixed at the start so nobody invents conflicting ones. */
export function seedTimeline(state: GameState): void {
  if ((state.sim.timeline ?? []).length) return;
  addTimeline(state, -5 * 1440 + 3 * 60 + 10, "the 72 hours later removed from the player's memory begin (the last thing they hold clearly is a doorway)", { hidden: true });
  addTimeline(state, -2 * 1440 + 3 * 60 + 10, "the player arrives at the Ninefold clinic unconscious, escorted by two unbadged people (Quiet Division), and the 72 hours are removed; the intake record was later amended to read 'routine Recall session'", { hidden: true });
  addTimeline(state, 1 * 1440 + 23 * 60 + 45, "the player wakes in Recovery Room 4 at the Ninefold clinic");
}
