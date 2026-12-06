/**
 * The beat: decide first, then write.
 *
 * The narrator used to decide what was true WHILE writing prose, and every check
 * (ledger, post-check, lint) ran after the player had read it, so mistakes
 * reached the screen and were patched a turn later. Now each narration opens with
 * a short hidden <beat>: the turn's decisions, in structured form. Code checks it
 * against the record BEFORE any prose is shown; a rejected beat is redone unseen,
 * and an accepted beat is committed at once in the narrator's exact words (new
 * specifics to canon, times to the timeline). The prose is then written from it.
 *
 *   <beat>
 *   outcome: what happens as a result of the player's action
 *   new: thing = exact detail; thing = exact detail   (or none)
 *   times: 00:19 = the records request came from upstairs; three days ago = ...   (or none)
 *   reveals: Odette: the 03:10 intake <- she was on shift   (or none)
 *   changes: what is new for the player this turn (information, a cost, a consequence, an opening)
 *   </beat>
 */
import { addCanon, type GameState } from "./state.js";
import { addTimeline, parseWhenX, sameEvent, timelineConflict, whenEntry } from "./timeline.js";

export interface Beat {
  raw: string;
  outcome: string;
  news: Array<{ thing: string; detail: string }>;
  times: Array<{ when: string; what: string }>;
  reveals: Array<{ who: string; what: string; source: string }>;
  changes: string;
}

const none = (v: string) => !v.trim() || /^(none|n\/a|-|nothing|no)\.?$/i.test(v.trim());
const items = (v: string) => (none(v) ? [] : v.split(/\s*;\s*/).map((x) => x.trim()).filter(Boolean));

/** Read a beat block (the text between <beat> and </beat>). Fields may be missing. */
export function parseBeat(raw: string): Beat {
  const field = (k: string) => new RegExp(`^\\s*${k}\\s*:\\s*(.*)$`, "im").exec(raw)?.[1]?.trim() ?? "";
  const split = (x: string, sep: RegExp) => {
    const m = sep.exec(x);
    return m ? [x.slice(0, m.index).trim(), x.slice(m.index + m[0].length).trim()] : [x.trim(), ""];
  };
  return {
    raw,
    outcome: field("outcome"),
    news: items(field("new")).map((x) => split(x, /\s*=\s*/)).map(([thing, detail]) => ({ thing, detail })),
    times: items(field("times")).map((x) => split(x, /\s*=\s*/)).map(([when, what]) => ({ when, what })),
    reveals: items(field("reveals")).map((x) => {
      const [left, source] = split(x, /\s*<-\s*/);
      const [who, what] = split(left, /\s*:\s*/);
      return { who, what, source };
    }),
    changes: field("changes"),
  };
}

const words = (t: string) => new Set((t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length >= 4 && !STOP.has(w)));
const STOP = new Set(["that", "this", "with", "from", "into", "they", "their", "them", "were", "have", "been", "when", "then", "than", "what", "player", "your", "about", "after", "before", "says", "said", "there", "still", "just"]);
const overlap = (a: string, b: string) => {
  const A = words(a);
  const B = words(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / Math.min(A.size, B.size);
};
/** Shared words over all words: "NIGHT-3" is not "the night carer's vitals round". */
const jaccard = (a: string, b: string) => {
  const A = words(a);
  const B = words(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / (A.size + B.size - n);
};
const PAST = /\b(was|were|came|went|left|arrived|logged|filed|sent|signed|opened|closed|happened|missed|did|had|took|brought|ran|made|called|met|saw|stamped|sealed|booked)\b/i;

export interface BeatContext {
  /** the player did something in the world this turn (not a question to the game, a command or creation) */
  action: boolean;
  /** recent beats' "changes", newest last */
  recentChanges: string[];
}

/**
 * Check a beat against the record. Returns what must be fixed before any prose
 * is written; empty means it can go ahead.
 */
export function checkBeat(b: Beat, state: GameState, ctx: BeatContext): string[] {
  const errs: string[] = [];
  const nowAt = state.clock.day * 1440 + state.clock.minute;
  for (const t of b.times) {
    const pw = parseWhenX(t.when, nowAt);
    if (!pw) continue;
    const clash = timelineConflict(state, pw.at, t.what, pw.approx);
    if (clash) errs.push(`times: "${t.when} = ${t.what}" contradicts the timeline: it's fixed at ${whenEntry(clash)} ("${clash.what}")${clash.at > nowAt ? ", which is UPCOMING: it hasn't happened yet" : ""}. Use that time (if someone misremembers, let it be corrected).`);
    // this turn's own events may run ahead of the clock it started at (the narration advances it)
    else if (pw.at > nowAt + Math.max(60, state.sim.turnCap ?? 0) && PAST.test(t.what) && !/\b(will|due|scheduled|booked for|expected|planned)\b/i.test(t.what)) errs.push(`times: "${t.when} = ${t.what}" is told as past, but ${whenEntry({ at: pw.at, approx: pw.approx })} is still ahead (it's ${whenEntry({ at: nowAt })}).`);
    else {
      const upcoming = (state.sim.timeline ?? []).find((e) => e.at > nowAt && sameEvent(e.what, t.what, 0.6));
      if (upcoming && pw.at <= nowAt && PAST.test(t.what)) errs.push(`times: "${t.what}" is UPCOMING (${whenEntry(upcoming)}); it hasn't happened yet.`);
    }
  }
  // a specific already on record, re-told differently
  const canon = state.sim.canon ?? [];
  for (const n of b.news) {
    if (!n.thing || !n.detail) continue;
    // only against a specific committed under the same name ("thing: detail"), never a fact that merely shares words
    const fact = canon.find((c) => {
      const head = /^([^:]{2,80}):\s/.exec(c.fact)?.[1];
      return !!head && jaccard(head, n.thing) >= 0.6;
    });
    if (fact && overlap(fact.fact.replace(/^[^:]*:\s*/, ""), n.detail) === 0) errs.push(`new: "${n.thing} = ${n.detail}" — the record already says: "${fact.fact}". Keep what's established, or show it change on-screen.`);
  }
  for (const r of b.reveals) {
    // only a "who: what" reveal can be held to a source; a stray gesture or note isn't one
    if (!r.who || !r.what || r.who.split(/\s+/).length > 5 || /^(the )?(player|you)$/i.test(r.who)) continue;
    // about themselves ("she has no access to the roster", "I work nights") they know first-hand
    if (/^(she|he|they|i|her|his|their|my|i'm|she's|he's|they're)\b/i.test(r.what) || /^(their own|themselves|first-hand|her own|his own)/i.test(r.source)) continue;
    // reading it off something in front of them is its own source
    const onRecord = /\b(slate|log|logs|record|records|screen|board|file|roster|queue|tag|sign|notice|registry|ledger|readout|display|form|sheet|receipt|manifest)\b/i.test(r.what);
    if (none(r.source) && !onRecord) errs.push(`reveals: ${r.who} reveals "${r.what}" but how do they know it? Give the source (saw it, was told by whom, their job, a record), or they don't know it.`);
    else if (!/familiar/i.test(r.who) && /\b(the player's|your|their) (familiar|earpiece|lens(es)?)\b|\boverheard (the|your) familiar\b/i.test(r.source)) errs.push(`reveals: ${r.who} can't know "${r.what}" from the player's familiar: it speaks privately in the player's ear.`);
  }
  if (ctx.action) {
    if (none(b.changes)) errs.push("changes: something must change for the player this turn: new information, a cost, a consequence, time moving, or another way in. A flat no with nothing else is a stall.");
    else if (ctx.recentChanges.slice(-2).length === 2 && ctx.recentChanges.slice(-2).every((c) => overlap(c, b.changes) >= 0.7)) errs.push(`changes: "${b.changes}" is the same as the last two turns. Move it forward: what it would take, a cost, someone else, a consequence of pushing.`);
  }
  return errs;
}

/** Record an accepted beat at once: new specifics to canon, times to the timeline, in the narrator's own words. */
export function commitBeat(b: Beat, state: GameState): void {
  const nowAt = state.clock.day * 1440 + state.clock.minute;
  for (const n of b.news.slice(0, 4)) if (n.thing && n.detail) addCanon(state, `${n.thing}: ${n.detail}`.slice(0, 300));
  for (const t of b.times.slice(0, 4)) {
    const pw = parseWhenX(t.when, nowAt);
    if (pw && t.what) addTimeline(state, pw.at, t.what, { approx: pw.approx });
  }
  const s = state.sim;
  s.beats = [...(s.beats ?? []), { t: state.turn, changes: b.changes.slice(0, 200), outcome: b.outcome.slice(0, 200) }].slice(-6);
}

/** What the narrator is told about the beat (per turn, after the action). */
export const BEAT_FORMAT = `Before the narration, write your decisions for this turn in a hidden block (the player never sees it; code checks it against the record first, then you write the prose from it, adding no other specifics):
<beat>
outcome: what happens as a result of what the player did (the rolled result, if you rolled)
new: each specific you invent now that must stay true, "thing = exact detail" separated by ";" (a code, an object and where it is, a name, an amount, a layout detail), or none
times: each time, date or "N days ago" the narration will state, "when = what happened or is due", or none
reveals: each thing someone tells the player, "who: what <- how they know it" (saw it, was told by whom, their job, a record), or none
changes: what is new for the player after this turn (information, a cost, a consequence, an opening, time moving)
</beat>
Then the narration.`;

const HHMM = /\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/g;
/** Clock times the prose states that the beat didn't decide and the record doesn't hold (only checked when a beat was written). */
export function unvettedTimes(prose: string, beat: Beat | null, state: GameState): string[] {
  if (!beat) return [];
  const norm = (m: RegExpMatchArray) => `${m[1].padStart(2, "0")}:${m[2]}`;
  const said = [...prose.matchAll(HHMM)].map(norm);
  if (!said.length) return [];
  const known = new Set<string>();
  const add = (t: string) => {
    for (const m of t.matchAll(HHMM)) known.add(norm(m));
  };
  for (const t of beat.times) add(`${t.when} ${t.what}`);
  for (const n of beat.news) add(`${n.thing} ${n.detail}`);
  for (const e of state.sim.timeline ?? []) add(whenEntry(e));
  for (const c of state.sim.canon ?? []) add(c.fact);
  add(JSON.stringify(state.sim.agenda ?? []));
  const m = state.clock.minute;
  add(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
  return [...new Set(said.filter((t) => !known.has(t)))];
}
