/**
 * The beat: decide first, then write.
 *
 * The narrator used to decide what was true WHILE writing prose, and every check
 * (ledger, post-check, lint) ran after the player had read it, so mistakes
 * reached the screen and were patched a turn later. Now every turn in play first
 * calls decide(): the turn's decisions, in structured form. Code checks them
 * against the record BEFORE any prose exists; a rejected decision comes back as a
 * tool error and is redone unseen, and an accepted one is committed at once in the
 * narrator's exact words (new specifics to canon, times to the timeline). The
 * prose is then written from it.
 *
 * parseBeat() reads the same decisions written as text (tests, debugging):
 *   outcome: what happens as a result of the player's action
 *   new: thing = exact detail; thing = exact detail   (or none)
 *   times: 00:19 = the records request came from upstairs; three days ago = ...   (or none)
 *   reveals: Odette: the 03:10 intake <- she was on shift   (or none)
 *   changes: what is new for the player this turn
 */
import { addCanon, type GameState } from "./state.js";
import { record } from "./story.js";
import { checkHooks, commitHooks, type HookMoves } from "./hooks.js";
import { addTimeline, parseWhenX, sameEvent, timelineConflict, whenEntry } from "./timeline.js";

export interface Beat {
  raw: string;
  outcome: string;
  news: Array<{ thing: string; detail: string }>;
  times: Array<{ when: string; what: string }>;
  reveals: Array<{ who: string; what: string; source: string }>;
  changes: string;
  /** exactly where the player is at the end of the turn */
  at?: string;
  /** what the player now HAS that they didn't (a fact, an item, access, a real lead), or none */
  progress?: string;
  /** cycles paid (negative) or received (positive) this turn */
  cycles?: number;
  /** hooks raised, moved and answered this turn (src/hooks.ts) */
  hooks?: HookMoves;
}

const none = (v: string) => !v.trim() || /^(none|n\/a|-|nothing|no)\.?$/i.test(v.trim());
const items = (v: string) => (none(v) ? [] : v.split(/\s*;\s*/).map((x) => x.trim()).filter(Boolean));

/** Read decisions written as text (see the header). Fields may be missing. */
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
  /** recent action turns' progress, newest last ("" = none) */
  recentProgress?: string[];
  /** the player's balance when the turn began (code may have moved it since) */
  startCredits?: number;
  /** the player's input this turn (a position change it doesn't explain is a slip) */
  input?: string;
}

/** Words in the player's input that can carry them somewhere. */
const MOVES = /\b(go|goes|going|went|walk|walks|head|heads|leave|leaves|exit|enter|enters|step|steps|climb|take|takes|ride|board|follow|follows|return|run|runs|cross|move|moves|travel|back|out|inside|outside|into|onto|upstairs|downstairs|up|down|sleep|wait|hide|approach|sit|stand|lie|duck|slip|wander|drive|hop|jump|catch|get|towards?|through|over|across|home|away|pod|tram|lift|stairs?|door|check|search|look|examine|inspect|open|try|grab|pick|reach|touch)\b/i;
/** "walking toward X", "leaving A for X": arriving at X is the same move finishing. */
const bound = (at: string) => /\b(?:toward|towards|bound for|heading (?:to|for)|on (?:the|their|your) way to|for|to)\s+(.+)$/i.exec(at)?.[1] ?? "";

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
  // money: the balance is code's, and the decision must agree with it
  if (typeof b.cycles === "number" && ctx.startCredits !== undefined) {
    const codeDelta = state.player.credits - ctx.startCredits;
    if (codeDelta !== 0 && b.cycles !== codeDelta) errs.push(`cycles_change: your code already moved the balance by ${codeDelta} this turn (it is ${state.player.credits} now); cycles_change must be ${codeDelta}.`);
    else if (codeDelta === 0 && b.cycles < 0 && state.player.credits + b.cycles < 0) errs.push(`cycles_change: the player has only ${state.player.credits} cycles; they can't pay ${-b.cycles}. Let the payment fail, or find another way.`);
  }
  if (b.hooks) errs.push(...checkHooks(b.hooks, state, ctx.action));
  // position: the player stays where they were unless something carried them (the model restates it every turn and can slide back to a stale one)
  const spot = state.sim.spot;
  if (b.at && spot && spot.loc === state.player.location && ctx.input !== undefined && !MOVES.test(ctx.input) && overlap(spot.at, b.at) < 0.34 && !(bound(spot.at) && overlap(bound(spot.at), b.at) > 0))
    errs.push(`player_at: "${b.at}" puts the player somewhere new, but they were ${spot.at} and this turn ("${ctx.input.slice(0, 80)}") doesn't move them. Keep them where they are (copy it), unless something in the scene carried them; then say what.`);
  if (ctx.action) {
    if (none(b.changes)) errs.push("changes: something must change for the player this turn: new information, a cost, a consequence, time moving, or another way in. A flat no with nothing else is a stall.");
    // the substance, not the wording: three action turns running with nothing gained is a wall, whoever says no
    else if (b.progress !== undefined && none(b.progress) && (ctx.recentProgress ?? []).slice(-2).length === 2 && (ctx.recentProgress ?? []).slice(-2).every((p) => none(p))) errs.push("progress: this is the third turn running where the player gains nothing (refusals and redirections to another gatekeeper don't count). This turn something must give: a door opens, someone slips, a cost buys a real answer, the obstacle itself turns out to be a clue, or the opposition acts and reveals itself.");
    else if (ctx.recentChanges.slice(-2).length === 2 && ctx.recentChanges.slice(-2).every((c) => overlap(c, b.changes) >= 0.7)) errs.push(`changes: "${b.changes}" is the same as the last two turns. Move it forward: what it would take, a cost, someone else, a consequence of pushing.`);
  }
  return errs;
}

/**
 * Record an accepted beat at once: new specifics to canon, times to the timeline,
 * in the narrator's own words; where the player now stands; a payment the code
 * didn't make. Returns the state the prose must use ("Now: ...; balance N cycles").
 */
export function commitBeat(b: Beat, state: GameState, startCredits?: number): string {
  const nowAt = state.clock.day * 1440 + state.clock.minute;
  for (const n of b.news.slice(0, 4)) if (n.thing && n.detail) addCanon(state, `${n.thing}: ${n.detail}`.slice(0, 300));
  for (const t of b.times.slice(0, 4)) {
    const pw = parseWhenX(t.when, nowAt);
    if (pw && t.what) addTimeline(state, pw.at, t.what, { approx: pw.approx });
  }
  pushBeat(state, { changes: b.changes, outcome: b.outcome, ...(b.progress !== undefined ? { progress: b.progress } : {}) });
  if (b.at) setSpot(state, state.player.location, b.at);
  const hooks = b.hooks ? commitHooks(b.hooks, state) : "";
  if (typeof b.cycles === "number" && b.cycles !== 0 && startCredits !== undefined && state.player.credits === startCredits) state.player.credits = Math.max(0, state.player.credits + Math.round(b.cycles));
  return `Now: ${b.at ? `${b.at}; ` : ""}balance ${state.player.credits} cycles.${hooks ? ` ${hooks}` : ""}`;
}

/** Remember an accepted decision's summary (the last few catch stalls). */
export function pushBeat(state: GameState, b: { changes: string; outcome: string; progress?: string }): void {
  record(state, "beat", [b]);
  const s = state.sim;
  s.beats = [...(s.beats ?? []), { t: state.turn, changes: String(b.changes ?? "").slice(0, 200), outcome: String(b.outcome ?? "").slice(0, 200), ...(typeof b.progress === "string" ? { progress: b.progress.slice(0, 200) } : {}) }].slice(-6);
}

/** Where exactly the player stands within a location. */
export function setSpot(state: GameState, loc: string, at: string): void {
  record(state, "spot", [loc, at]);
  state.sim.spot = { loc, at: String(at ?? "").slice(0, 160), t: state.turn };
}

/**
 * The decide() tool. The beat is data, so it travels as a tool call, never in the
 * prose stream: a structured block written at the head of the narration pulled the
 * model into "markup mode" (tool calls leaked as text, first-person slips), and a
 * rejection had to abort a live stream. As a tool call it is checked like any other
 * tool result, before a word of prose exists.
 */
export const DECIDE_TOOL = {
  name: "decide",
  description:
    "Decide this turn before narrating it (required once per turn, after any lookups or rolls, before any prose). Code checks your decisions against the record (timeline, facts on record, who knows what) and either accepts them, committing them at once, or tells you what to fix. Then narrate from the accepted decisions, adding no other specifics. The player never sees this.",
  input_schema: {
    type: "object" as const,
    properties: {
      outcome: { type: "string", description: "What happens as a result of what the player did (the rolled result, if you rolled)." },
      new: {
        type: "array",
        description: "Each specific you invent now that must stay true: a code, an object and where it is, a name, an amount, a layout detail. Empty if none.",
        items: { type: "object", properties: { thing: { type: "string" }, detail: { type: "string", description: "the exact detail" } }, required: ["thing", "detail"] },
      },
      times: {
        type: "array",
        description: "Each time, date or 'N days ago' the narration will state. Empty if none.",
        items: { type: "object", properties: { when: { type: "string", description: "e.g. '00:19', 'three days ago', 'Friday 03:10'" }, what: { type: "string", description: "what happened or is due then" } }, required: ["when", "what"] },
      },
      reveals: {
        type: "array",
        description: "Each thing someone tells the player. Empty if none.",
        items: { type: "object", properties: { who: { type: "string" }, what: { type: "string" }, source: { type: "string", description: "how they know it: saw it, told by whom, their job, a record" } }, required: ["who", "what", "source"] },
      },
      changes: { type: "string", description: "What is new for the player after this turn: information, a cost, a consequence, an opening, time moving." },
      progress: { type: "string", description: "What the player now HAS that they didn't before this turn: a new fact, an item, access, a name with a reason to see them. Being refused, redirected to another gatekeeper, or told what paperwork is needed is 'none'." },
      hooks_opened: { type: "array", items: { type: "string" }, description: "Each NEW open question or promise this turn raises that the story must come back to (a record someone amended, a meeting set for 07:00, someone who promised to call), a few words each. Empty if none." },
      hooks_touched: { type: "array", items: { type: "string" }, description: "Ids from OPEN HOOKS (e.g. 'H2') that this turn moves forward or brings back into play. Empty if none." },
      hooks_closed: {
        type: "array",
        description: "OPEN HOOKS this turn answers on-screen. Empty if none.",
        items: { type: "object", properties: { hook: { type: "string", description: "its id, e.g. 'H2'" }, answer: { type: "string", description: "the answer the player now has" } }, required: ["hook", "answer"] },
      },
      player_at: { type: "string", description: "Exactly where the player is at the END of this turn, in a few words (e.g. 'on Kettle Street, at Marrow's half-lowered shutter'). If they walked somewhere, it's where they arrived." },
      cycles_change: { type: "integer", description: "Cycles the player paid (negative) or received (positive) this turn; 0 if none. Code applies it and tells you the balance." },
    },
    required: ["outcome", "changes", "progress", "player_at", "cycles_change"],
  },
};

/** The turn's instruction (after the action). */
export const DECIDE_NOTE = "Call decide() before you write any narration (look things up and roll first if you need to). Then narrate from the accepted decision: second person, present tense, prose only, adding no specifics it didn't decide. Never write tool calls or tags as text.";

/** A decide() call's input as a Beat (tolerant of missing or malformed fields). */
export function beatFromInput(input: unknown): Beat {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const arr = (v: unknown) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") as Array<Record<string, unknown>> : []);
  return {
    raw: JSON.stringify(o), // logged whole: a long decision is still one parseable record
    outcome: str(o.outcome),
    news: arr(o.new).map((x) => ({ thing: str(x.thing), detail: str(x.detail) })).filter((x) => x.thing && !none(x.detail)),
    times: arr(o.times).map((x) => ({ when: str(x.when), what: str(x.what) })).filter((x) => x.when && x.what),
    reveals: arr(o.reveals).map((x) => ({ who: str(x.who), what: str(x.what), source: str(x.source) })).filter((x) => x.who && x.what),
    changes: str(o.changes),
    at: str(o.player_at) || undefined,
    progress: typeof o.progress === "string" ? o.progress.trim() : undefined,
    hooks: {
      opened: (Array.isArray(o.hooks_opened) ? o.hooks_opened : []).map(str).filter(Boolean),
      touched: (Array.isArray(o.hooks_touched) ? o.hooks_touched : []).map(str).filter(Boolean),
      closed: arr(o.hooks_closed).map((x) => ({ hook: str(x.hook), answer: str(x.answer) })).filter((x) => x.hook),
    },
    cycles: typeof o.cycles_change === "number" && Number.isFinite(o.cycles_change) && Math.abs(o.cycles_change) <= 1e6 ? Math.round(o.cycles_change) : undefined,
  };
}

/**
 * What makes a narration unshowable, whatever it says: a tool call written out as
 * text (it never ran), the narrator speaking as "I" outside dialogue, a doubled
 * article left by a botched substitution. Returns the reason, or null.
 */
export function proseDefect(text: string): string | null {
  if (/<\/?(run_code|decide|beat|function_calls|invoke|tool_use)\b/.test(text)) return "it wrote a tool call out as text, so it never ran and the player would see the markup. Call tools only as real tool calls (run_code, decide)";
  const outside = text.replace(/"[^"]*"|“[^”]*”/g, " ");
  if (/(^|[.!?]\s+|\n\s*)I('d|'m|'ll|'ve|’d|’m|’ll|’ve)?\s+\p{Ll}/mu.test(outside)) return "it is narrated in the first person (\"I ...\") outside dialogue. The narration is second person, present tense: \"you\" are the player; the narrator is never \"I\"";
  const dbl = /\b(the|a|an)\s+(the|a|an)\b/i.exec(outside);
  if (dbl) return `it has a doubled article ("${dbl[0]}")`;
  // the record's day numbers are bookkeeping; people say "Friday", "three nights ago"
  const day = /\bDay\s*-\d+\b|\b(?:on|of|since|from|until|by|before|after) Day \d+\b|\bDay \d+,? (?:at )?\d{1,2}:\d{2}\b/.exec(text);
  if (day) return `it says "${day[0]}", the record's internal day number. In the story, say the weekday or how long ago ("Friday", "three nights back")`;
  return null;
}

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
