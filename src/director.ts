/**
 * The Director: the world's backbone, running between and around the DM.
 *
 *  - Time passes -> every faction clock rolls forward (stochastically, at its
 *    own rate). Full clocks become WorldEvents: things that happened in the
 *    city whether or not the player was there.
 *  - Days pass -> the economy ticks: Dividend, wages, asset income, upkeep.
 *  - Every turn -> a brief for the DM: unsurfaced events to bring in (news,
 *    rumor, a knock at the door), pacing advice from a tension meter, active
 *    threads and their next beats, clocks about to fill, the player's tier.
 *
 * The DM (the model) stays the author: it decides HOW events surface, creates
 * each faction's next clock when one fills, opens new threads from what the
 * player does, and reveals the faction web layer by layer. The Director just
 * makes sure the world never stands still and never forgets.
 */
import type { World } from "./world.js";
import { OFFER_WINDOW } from "./referee.js";
import { arcShape, MONEY_CAP, clockLong, clockString, compassLabel, tierOf, type GameState, type WorldEvent } from "./state.js";

export const DIVIDEND_PER_DAY = 20;

export interface TickReport {
  days: number;
  fired: WorldEvent[];
  ledger: string[]; // economy lines
}

/** Advance the clock by `minutes`, ticking faction clocks and the daily economy. */
export function passTime(state: GameState, minutes: number, rand: () => number = Math.random): TickReport {
  // Never let a bad value corrupt the clock; cap a single jump at a year.
  const m = Number.isFinite(minutes) ? Math.min(365 * 1440, Math.max(0, Math.round(minutes))) : 0;
  const before = state.clock.day;
  const total = state.clock.minute + m;
  state.clock.day += Math.floor(total / 1440);
  state.clock.minute = total % 1440;
  const days = state.clock.day - before;
  const report: TickReport = { days, fired: [], ledger: [] };

  // Faction clocks: expected ticks = perDay * elapsed days; roll the fraction.
  const elapsedDays = m / 1440;
  const skipLabel = days >= 1 ? `during a ${days}-day stretch ending ${clockString(state.clock)}` : undefined;
  const pull = state.sim.mysteryPull ?? 0;
  for (const c of state.sim.clocks) {
    if (c.done || (c.gate ?? 0) > pull) continue;
    const expected = c.perDay * elapsedDays;
    let ticks = Math.floor(expected);
    if (rand() < expected - ticks) ticks++;
    if (!ticks) continue;
    c.filled = Math.min(c.segments, c.filled + ticks);
    if (c.filled >= c.segments) {
      c.done = true;
      report.fired.push(addEvent(state, c.id, c.onFill, skipLabel));
    }
  }

  // Daily economy, once per midnight crossed. A shortfall becomes debt
  // (never silently forgiven); everything is clamped so nothing overflows.
  const p = state.player;
  const totals = new Map<string, number>();
  const add = (k: string, v: number) => totals.set(k, (totals.get(k) ?? 0) + v);
  let net = 0;
  for (let d = 0; d < days; d++) {
    let delta = DIVIDEND_PER_DAY;
    add("dividend", DIVIDEND_PER_DAY);
    if (p.occupation && p.occupation.wage) {
      delta += p.occupation.wage;
      add(p.occupation.title, p.occupation.wage);
    }
    for (const a of p.assets) {
      if (!a.income) continue;
      delta += a.income;
      add(a.name, a.income);
    }
    if (p.debt > 0) {
      const interest = Math.floor(p.debt * 0.01);
      p.debt = Math.min(MONEY_CAP, p.debt + interest);
      add("debt interest (owed)", interest);
    }
    const after = p.credits + delta;
    if (after < 0) {
      p.debt = Math.min(MONEY_CAP, p.debt - after);
      p.credits = 0;
    } else p.credits = Math.min(MONEY_CAP, after);
    net += delta;
  }
  if (days > 0) {
    const parts = [...totals]
      .sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]))
      .slice(0, 8)
      .map(([k, v]) => `${k} ${sign(v)}`);
    const more = totals.size > 8 ? `, +${totals.size - 8} more sources` : "";
    // money that lands on its own at midnight is shown in the fiction (a familiar's chime), never a silent jump
    state.sim.moneyNotice = `${days === 1 ? `Day ${before + 1}` : `Days ${before + 1}-${before + days}`}: ${parts.join(", ")} = net ${sign(net)} cyc, balance now ${p.credits}`;
    report.ledger.push(`${days === 1 ? `Day ${before + 1}` : `Days ${before + 1}-${before + days}`}: ${parts.join(", ")}${more} = net ${sign(net)} cyc${p.debt > 0 ? ` (debt now ${p.debt})` : ""}`);
  }
  return report;
}

export function addEvent(state: GameState, source: string, text: string, when?: string): WorldEvent {
  const ev: WorldEvent = { id: `ev${state.sim.nextId++}`, when: when ?? clockString(state.clock), source: clip(source, 80), text: clip(text, 400), surfaced: false };
  state.sim.events.push(ev);
  if (state.sim.events.length > 60) state.sim.events.splice(0, state.sim.events.length - 60);
  // Tension rises when the player actually meets the event (surface()), not when it happens off-screen.
  return ev;
}

/** Text from models or the DM going into the brief: bounded, and unable to close or forge our tags. */
export function clip(v: unknown, max = 200): string {
  const t = String(v ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1) + "…" : t;
}

/** Minimum game time per turn, so the world never freezes in long scenes. */
export const MIN_MINUTES_PER_TURN = 5; // a beat of talk; longer beats call advance() themselves

/**
 * Called after each DM turn: ensure time moves, give one faction a nudge
 * (the world keeps acting even when the player stays in one room), track
 * scene length, decay tension.
 */
export function afterTurn(state: GameState, minutesThisTurn: number, rand: () => number = Math.random): TickReport | null {
  const s = state.sim;
  s.quiet += 1;
  s.tension = Math.max(0, s.tension - 0.5);
  // Off-path counter: turns in a row with no movement on the player's own goal.
  const ambition = s.threads.filter((t) => t.kind === "path" && t.status === "active").reduce((a, t) => a + t.stage, 0);
  const mark = `${ambition}|${s.career?.history.length ?? 0}|${state.player.occupation?.title ?? ""}|${s.career?.firstRung ? 1 : 0}`;
  const prevMark = (s as { pathMark?: string }).pathMark;
  // a turn the ledger saw spent on their own career is on path, even without a milestone
  const working = (s.careerTurn ?? 0) >= state.turn - 1 && (s.careerTurn ?? 0) > 0;
  s.offPath = prevMark === undefined || prevMark !== mark || working ? 0 : (s.offPath ?? 0) + 1;
  (s as { pathMark?: string }).pathMark = mark;
  if (s.sceneLoc === state.player.location && minutesThisTurn < 240) s.sceneTurns += 1;
  else {
    s.sceneLoc = state.player.location;
    s.sceneTurns = 1;
  }
  const spent = Number.isFinite(minutesThisTurn) ? Math.max(0, minutesThisTurn) : 0;
  const report = spent < MIN_MINUTES_PER_TURN ? passTime(state, MIN_MINUTES_PER_TURN - spent, rand) : null;
  // Pulse: every turn one running clock moves a step, so the world visibly acts within a
  // normal session (not only during time-skips). Weighted by rate and by progress, so
  // plans that are nearly done tend to land instead of everything creeping in parallel.
  const running = s.clocks.filter((c) => !c.done && c.perDay > 0 && (c.gate ?? 0) <= (s.mysteryPull ?? 0));
  if (running.length) {
    const weight = (c: (typeof running)[number]) => c.perDay * (1 + (2 * c.filled) / c.segments);
    const total = running.reduce((a, c) => a + weight(c), 0);
    let r = rand() * total;
    const c = running.find((x) => (r -= weight(x)) <= 0) ?? running[0];
    c.filled += 1;
    s.offscreen.push(`${c.faction}: "${c.name}" advanced (${c.filled}/${c.segments})`);
    if (s.offscreen.length > 5) s.offscreen.shift();
    if (c.filled >= c.segments) {
      c.done = true;
      addEvent(state, c.id, c.onFill);
    }
  }
  // Prune finished history so state (and the brief) can't grow forever.
  const doneClocks = s.clocks.filter((c) => c.done);
  if (doneClocks.length > 40) {
    const drop = new Set(doneClocks.slice(0, doneClocks.length - 40));
    s.clocks = s.clocks.filter((c) => !drop.has(c));
  }
  const closed = s.threads.filter((t) => t.status === "resolved" || t.status === "failed");
  if (closed.length > 40) {
    const drop = new Set(closed.sort((a, b) => a.lastTurn - b.lastTurn).slice(0, closed.length - 40));
    s.threads = s.threads.filter((t) => !drop.has(t));
  }
  return report;
}

/** 4-word phrases that recur across the last few narrations (to stop motif loops). */
const STOPWORDS = new Set(
  "a an the and or but of to in on at for with by from as is are was were be been it its you your he she they them his her their we our i me my this that these those there here then than so not no do does did has have had into onto over under out up down off just very more most some any all each every what which who whom when where why how".split(" "),
);
/**
 * 4-word phrases that recur across the last few narrations (to stop motif
 * loops). Grams never cross sentence or number boundaries, need at least two
 * content words, and skip ones built from a name (so "Ilse Varga of Quiet
 * Division" isn't flagged just for being said twice).
 */
export function repeatedPhrases(narrations: string[], names: string[] = []): string[] {
  const nameWords = new Set(names.flatMap((n) => n.toLowerCase().split(/[^\p{L}']+/u)).filter((w) => w.length > 2));
  // Proper nouns (capitalized words that don't start a sentence) are names: saying them twice isn't a motif.
  for (const n of narrations) {
    for (const m of n.matchAll(/(?<![.!?]\s|^|["“])\b(\p{Lu}[\p{L}'-]+)/gmu)) nameWords.add(m[1].toLowerCase());
  }
  const seen = new Map<string, Set<number>>();
  narrations.forEach((n, i) => {
    for (const sentence of n.toLowerCase().split(/[.!?;:"“”()\n\d]+/)) {
      const w = sentence.split(/[^\p{L}']+/u).filter(Boolean);
      for (let k = 0, len = 3; k + len <= w.length; len === 3 ? (len = 4) : ((len = 3), k++)) {
        const gram = w.slice(k, k + len);
        const content = gram.filter((x) => !STOPWORDS.has(x) && x.length > 2);
        if (content.length < 2) continue;
        if (gram.some((x) => nameWords.has(x)) || gram.filter((x) => /^[\p{Lu}]/u.test(x)).length) continue;
        const g = gram.join(" ");
        (seen.get(g) ?? seen.set(g, new Set()).get(g)!).add(i);
      }
    }
  });
  // prefer the longer phrase when a 3-gram is just part of a repeated 4-gram
  const hits = [...seen].filter(([, ix]) => ix.size >= 2).map(([g]) => g);
  return hits.filter((g) => !hits.some((h) => h !== g && h.includes(g))).slice(0, 8);
}

/**
 * Cheap checks on the DM's last narration: the voice rules the prompt states
 * but nothing enforced (an "I" narrator, past tense, physical money).
 */
export function voiceLint(narration: string, playerName = ""): string[] {
  const out: string[] = [];
  // drop quoted speech: NPCs may say "I" and use the past tense
  const prose = narration.replace(/["“][^"”]*["”]/g, " ");
  // the player is "you", never "Ines lifts her hands" / "Ines's arm"
  const first = playerName.trim().split(/\s+/)[0];
  if (first && first.length > 1 && new RegExp(`(?<![\\p{L}])${first.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}('s|’s)?\\s+(\\p{Ll}+s|hands?|arms?|eyes?|face|voice)\\b`, "u").test(prose)) out.push(`the player written in the third person ("${first} ..."): always "you"`);
  // any sentence that opens with "I" + a verb outside dialogue ("I keep my hands loose", "I call Bettina")
  if (/(^|[.!?]\s+|[—:]\s*)(I'm|I'll|I've|I'd|I\s+(?!\p{Lu})\p{Ll}+)/mu.test(prose)) out.push('narrated as "I" (the narrator is never I: the player writes "I", you write "you")');
  const past = (prose.match(/\byou\s+(\w+ed|walked|climbed|knocked|said|took|went|looked|turned|saw|felt|stood|sat|ran|gave|slid|slept|woke|came|didn't|were|had)\b/gi) ?? []).filter((m) => !/\byou\s+(need|seed|feed|bleed|speed|exceed|proceed|succeed)\b/i.test(m)).length;
  const present = (prose.match(/\byou\s+(walk|climb|knock|say|take|go|look|turn|see|feel|stand|sit|run|put|give|are|have|do|don't|can|hear|keep|find|get|notice|know)\b/gi) ?? []).length;
  if (/\b(your roll|the roll|roll(ed)? (came|comes)|the check|DC\s*\d+|(passed|failed) (the|a|your) check|I'm narrating)\b/i.test(prose)) out.push("game mechanics in the prose (rolls/checks are shown separately)");
  if (past >= 2 && past > present) out.push("slipped into past tense (always present tense)");
  if (/\b(phones?|smartphones?|vids?|texting|texted|e-?mails?|selfies?|the internet|websites?|apps? store|hackers?|cyberspace|jack(ed|ing)? in|chrome implants?|neon)\b/i.test(prose)) out.push("anachronism (phones, vids, email, the internet, neon...): 2100 has familiars, lenses, messages, the Manifold");
  if (/\b(coins?|banknotes?|cash|a stack of (notes|cycles)|bills|cycles? (slide|slid|clink|clinked|face up)|the notes back)\b/i.test(prose)) out.push("cycles shown as physical money (they're an account balance)");
  if (/\b(flooded|flooding|drowning|drowned (square|street|market|city)|rivers?|harbou?rs?|tides?|tidal|fishing boats?|fishmongers?|the sea\b|wet (floor|tiles|light|pavement|street|stone|root)s?|rain-(slick|soaked)|wet[- ](stone|ash|paving|cobbles|dark)|(trees?|eaves|gutters?) drip\w*|drip\w* from|gutters?|puddles?)\b/i.test(prose.replace(/[^.!?]*\b(2061|the flood)\b[^.!?]*/gi, " "))) out.push("water texture in the present day (flooded/drowning/river/harbour/tide/fishing/wet floors): the city is dry now; the 2061 flood is history only");
  return out;
}
const MIND_RE = /\b(Minds?|familiar|CANTOR|NINE|civic voice|the voice|Manifold|lenses|shard|drone|ledger-voice|the system|avatar|fork)\b/i;

/** The per-turn brief injected into the DM's context. */
/** How many make-something-happen directives the DM gets in one turn. */
export const MAX_PUSHES = 2;

export function directorBrief(state: GameState, world?: World): string {
  const s = state.sim;
  const p = state.player;
  const out: string[] = [];
  // Pushes ask the DM to make something happen. They are ranked and capped (at most
  // MAX_PUSHES a turn), and the ones that need the story to cut, move or skip only
  // apply on turns where the player asked for that (no TURN SCOPE cap, no STAY PUT):
  // the player's own action always comes first.
  const free = s.turnCap == null && !s.moveLock;
  const pushes: Array<{ rank: number; text: string; needsFree?: boolean }> = [];
  const push = (rank: number, text: string, needsFree = false) => pushes.push({ rank, text, needsFree });

  const pending = s.events.filter((e) => !e.surfaced).slice(-4);
  if (pending.length) {
    out.push(
      (s.mysteryPull ?? 0) === 0
        ? "WORLD EVENTS not yet surfaced. The player hasn't chosen the mystery, so these are DISTANT NEWS: a line on a public surface, a stranger's gossip, a changed street. Never in the player's own scene, never through people they work with, never aimed at them. At most ONE, only in a quiet beat, never as a new lead or offer, never tacked onto the end of a turn; skip it if this turn already brings something new. Then surface(id):"
        : "WORLD EVENTS not yet surfaced (bring at most ONE in, naturally, in a quiet beat: news on a public surface, gossip, a message, a changed street, an NPC reacting; skip it if this turn already brings something new; then call surface(id)):",
    );
    for (const e of pending) out.push(`- ${e.id} [${clip(e.when, 60)}, ${clip(e.source, 40)}] ${clip(e.text, 300)}`);
  }

  const pathKinds = new Set(Object.values(s.registry.threadKinds).filter((k) => k.meta?.spotlight === "path").map((k) => k.id));
  const ambition = s.threads.filter((t) => (t.kind === "path" || pathKinds.has(t.kind)) && t.status === "active").sort((a, b) => b.lastTurn - a.lastTurn);
  if (state.mode.kind !== "creation") {
    const C = s.career;
    if (ambition.length || C) {
      out.push("SPOTLIGHT: THE PLAYER'S OWN GOALS (this is what they came to play: keep a concrete, attemptable step toward it in reach, one at a time; the mystery simmers in the background unless they pursue it):");
    }
    if (C) {
      out.push(`- CAREER (careers/current.md): now "${clip(C.position.title, 80)}" (${clip(C.position.employer, 60)}). It grows in whatever direction they play. Open directions:`);
      for (const b of C.branches.slice(0, 8)) out.push(`    [${b.id}] ${clip(b.direction, 80)} → ${clip(b.title, 80)}: ${clip(b.milestone, 200)}${b.fits ? ` (fits: ${clip(b.fits, 60)})` : ""}`);
      out.push(`  These are suggestions, not rails. When one is achieved: grow("<id>"). If the player heads somewhere unlisted, that IS their career: branch({...}) and support it.`);
      if (C.firstRung) out.push(`- FIRST RUNG (offer it within the next turn or two): ${clip(C.firstRung.who, 120)}, at ${clip(C.firstRung.where, 120)}, offers: ${clip(C.firstRung.task, 200)}`);
    }
    if (ambition.length) {
      const recentBeats = s.spotlight ?? [];
      if (recentBeats.length >= 3 && recentBeats.slice(-3).every((k) => k === "other")) {
        out.push("- SPOTLIGHT BUDGET SPENT: the last beats all went to background threads. This turn belongs to the player's own path; tie any mystery content to their work, don't detour them.");
      }
      let stalledShown = false;
      const offerOpen = (s.offers ?? []).some((t) => state.turn - t <= OFFER_WINDOW);
      const hasJob = !!p.occupation?.title && !p.occupation.backstory;
      if (offerOpen) out.push(`NO NEW OFFERS: someone offered the player work ${state.turn - Math.max(...s.offers!)} turn(s) ago. No new jobs, gigs, trials or postings until they take it up, finish it or turn it down; pay off what's open before adding more. Most people aren't hiring.`);
      for (const t of ambition.slice(0, 2)) {
        out.push(`- ${t.id} "${clip(t.title, 80)}" stage ${t.stage} next: ${clip(t.next, 200)}`);
        const idle = state.turn - t.lastTurn;
        if (idle >= 4 && !stalledShown && !offerOpen) {
          stalledShown = true;
          // a job the player already has is the step: deepen it instead of handing out another one
          if (hasJob) push(4, `AMBITION STALLED (${idle} turns without progress). Don't offer a new job: move the one they have (${clip(p.occupation!.title, 60)}) forward: a hard shift that tests them, a payday, a chance at promotion, a coworker who wants something. When they complete a step, beat("${t.id}", ...) and pay or promote them.`);
          else push(4, `AMBITION STALLED (${idle} turns without progress). Put ONE concrete step in reach: a trial, a test task, a first job, a class, a sandbox to build in. If a gatekeeper refuses, they name exactly what would earn a yes, and it's doable now. When the player completes a step, beat("${t.id}", ...) and pay or promote them.`);
        }
      }
      if (ambition.length > 2) out.push(`  (+${ambition.length - 2} more personal goals in sim.threads)`);
    } else {
      out.push("MISSING: no 'path' thread for the player's ambition. Open one now with thread({id:'ambition', kind:'path', title, next}) where next is a concrete first rung within reach (a person to see, a job to try, a place to go).");
    }
  }
  // The mystery is opt-in: tell the DM exactly how much of it the player has asked for.
  const pull = s.mysteryPull ?? 0;
  if (state.mode.kind !== "creation") {
    out.push(
      pull === 0
        ? "MYSTERY: not pulled (0). Keep it out of the way: no NPC brings it up, no scene is about it, and career props (forms, stamps, jobs, tests) carry no clinic, Halden-Ito or 2061 marks. At most one faint, never-repeated ambient oddity every few scenes, different each time. If the player picks at something, answer honestly and let them find the next yarn."
        : pull < 3
          ? `MYSTERY: lightly pulled (${pull}). The player has picked at it: when they dig, reward them with real leads (one clue at a time, three paths to every conclusion). Don't push it on them when they're doing other things.`
          : `MYSTERY: pulled hard (${pull}). They're in it now: the conspiracy has noticed them and may act on them directly (gated clocks are live).`,
    );
  }
  const threads = s.threads.filter((t) => t.status === "active" && t.kind !== "path" && (t.known || pull > 0));
  if (threads.length) {
    out.push("BACKGROUND THREADS (advance with beat(); the player only knows the ones marked known; if the player has declined a hook twice, let it simmer off-screen):");
    // stalest first, but rotate past the first 5 so every thread eventually gets attention
    const sorted = threads.sort((a, b) => a.lastTurn - b.lastTurn);
    const k = sorted.length > 5 ? state.turn % sorted.length : 0;
    for (const t of [...sorted.slice(k), ...sorted.slice(0, k)].slice(0, 5)) {
      out.push(`- ${t.id} "${clip(t.title, 80)}" (${t.kind}, stage ${t.stage}${t.known ? ", known" : ", unknown to player"}) next: ${clip(t.next, 200)}`);
    }
    if (threads.length > 5) out.push(`  (+${threads.length - 5} more in sim.threads)`);
  }
  // Promises and appointments: NPCs who said "tomorrow at nine" must show up.
  const now = state.clock.day * 1440 + state.clock.minute;
  const due = (s.agenda ?? []).filter((a) => a.due <= now);
  const soon = (s.agenda ?? []).filter((a) => a.due > now).sort((a, b) => a.due - b.due).slice(0, 4);
  if (due.length) {
    out.push("AGENDA DUE NOW (resolve these this turn: the NPC shows up, pays, decides, or visibly fails to; then done(id)):");
    for (const a of due.slice(0, 5)) out.push(`- ${a.id}: ${clip(a.text, 200)}`);
  }
  if (soon.length) {
    out.push(`AGENDA COMING UP (if the player waits, rests or sleeps, advance() straight to the next one): ${soon.map((a) => `${a.id} at ${clockLong({ day: Math.floor(a.due / 1440), minute: a.due % 1440 })} (in ${fmtGap(a.due - now)}): ${clip(a.text, 120)}`).join("; ")}`);
  }
  if (state.mode.kind !== "creation" && (s.offPath ?? 0) >= 4) {
    push(5, `OFF PATH for ${s.offPath} turns: nothing has moved on the player's own goal. Wrap up the side plot THIS turn and steer the next scene to their career (the first rung or an open direction). Add no new mystery hooks until they're back on it.`, true);
  }
  const working = (s.careerTurn ?? 0) > 0 && (s.careerTurn ?? 0) >= state.turn - 2;
  if (s.career && (s.career.history.length === 0 || (s.offPath ?? 0) >= 3) && state.turn >= 4 && state.turn % 3 === 1 && !working && s.career.branches.length) {
    const b = s.career.branches[Math.floor(state.turn / 3) % s.career.branches.length];
    push(6, `CAREER NOT YET IN THE FICTION: this turn, let the player hear of one open direction through the world (an NPC's offer, a posted job, a rumor), concretely: who, where, what it pays. Try [${b.id}] ${clip(b.direction, 80)} → ${clip(b.title, 80)}.`);
  }
  if (working) {
    out.push("CAREER IN PROGRESS: the player is working toward a rung right now. Don't re-offer a rung they already have or restart the trial. Bring the current test to a verdict: if they met the condition, pay out (hire, pay, promote with grow()/job()) THIS turn. One condition per test; no stacking new ones.");
  }
  const shape = arcShape(`${p.flags.ambition ?? ""} ${p.flags.creation_said ?? ""}`);
  if (state.mode.kind !== "creation" && shape.manifold && state.turn >= 3 && !p.frontier.manifold && p.realm === "physical") {
    push(7, "MANIFOLD AMBITION, NEVER DIVED: their goal lives in the Manifold. This turn, put a dive in reach: a cradle hour (the cradle parlour above the chandlery on Kettle Street, 2 cyc/hour) or the glance-point into locations/manifold/kettle-commons.md, where Builders' Row has starter plots and the job board has building gigs. Building happens there, hands-on.");
  }
  if (state.mode.kind !== "creation" && shape.dark && !(shape.turn && p.arc.moments.length >= 4)) {
    out.push("DARK PATH: the player wants a criminal life. Offer real crimes with real marks and real payouts (and real risks). Don't steer them into honest work, don't make every mark sympathetic, don't let crowds veto it: disapproval is heat or reputation, not a closed door. They decide how kind to be.");
  }
  if (p.occupation?.backstory) out.push(`BACKSTORY JOB: "${clip(p.occupation.title, 80)}" is the day job they had before; it's not their career. Don't anchor scenes on it unless they choose to.`);
  if (p.occupation && !p.occupation.backstory && !/\(trial\)/i.test(p.occupation.title)) {
    out.push(`GRANTED: they hold "${clip(p.occupation.title, 80)}" at ${clip(p.occupation.employer, 60)} (~${p.occupation.wage}/day). Never re-gate it: nobody treats them as a visitor or applicant for it again unless they're fired on-screen with job(null).`);
  }
  if ((s.gateStall ?? 0) >= 2) {
    push(1, `PAY OUT NOW: gatekeepers have added ${s.gateStall} conditions in a row without paying out. This turn the player gets what the last test promised (hired, paid, promoted, recorded with job()/grow()/earn()). No new conditions.`);
  }
  if ((s.failStreak ?? 0) >= 2) {
    push(2, `FAILED ${s.failStreak} CHECKS IN A ROW. Don't make them fail at the same task again: the next attempt at this goal succeeds (perhaps with a cost), or the failure opens a different concrete way forward. A partial success counts as progress. The gatekeeper does NOT close the door this turn (no "come back tomorrow", no "trial's off").`);
  }
  try {
    const names = (world?.ls("npcs/") ?? []).map((f) => f.replace(/^npcs\/|\.md$/g, "").replace(/-/g, " ")).filter((n) => n.length > 2);
    const used = [...new Set([p.name.toLowerCase(), ...names].filter(Boolean))];
    if (used.length) out.push(`NAMES IN USE (new NPCs need different first AND last names, and a distinct age, look and way of talking): ${used.slice(0, 40).join(", ")}`);
  } catch {
    /* no world handy */
  }
  if (s.offscreen.length) out.push(`RECENT OFF-SCREEN MOVES (foreshadow lightly; the player doesn't see these directly): ${s.offscreen.slice(-5).map((x) => clip(x, 120)).join("; ")}`);

  const hot = s.clocks.filter((c) => !c.done && c.filled / c.segments >= 0.6 && (c.gate ?? 0) <= pull).sort((a, b) => b.filled / b.segments - a.filled / a.segments);
  if (hot.length) {
    out.push("CLOCKS NEAR FILLING (foreshadow them — signs, rumors, nervous NPCs):");
    for (const c of hot.slice(0, 5)) out.push(`- ${c.id} [${c.faction}] ${clip(c.name, 100)} ${c.filled}/${c.segments} (${c.visibility})`);
    if (hot.length > 5) out.push(`  (+${hot.length - 5} more)`);
  }
  const running = new Set(s.clocks.filter((c) => !c.done).map((c) => c.faction));
  const everActed = new Set(s.clocks.map((c) => c.faction));
  const idle = Object.values(s.registry.factions)
    .filter((f) => !running.has(f.id) && (everActed.has(f.id) || f.origin !== "seed"))
    .map((f) => f.id);
  if (idle.length) {
    // rotate so every faction gets its turn to be noticed
    const k = state.turn % idle.length;
    const shown = [...idle.slice(k), ...idle.slice(0, k)].slice(0, 4);
    out.push(`FACTIONS WITH NO RUNNING CLOCK (give each a next move with clock({...})): ${shown.join(", ")}`);
  }
  if (s.sceneTurns >= 6) {
    push(3, `SCENE HAS RUN ${s.sceneTurns} TURNS at ${state.player.location}: END IT THIS TURN. Resolve what's pending (pay, verdict, consequence), then cut: time-skip with advance()/downtime() or move the player somewhere new.`, true);
  } else if (s.sceneTurns >= 4) {
    push(3, `SCENE RUNNING LONG: ${s.sceneTurns} turns at ${state.player.location}. Cut forward now: resolve what's pending, let the player leave, time-skip, or have something arrive. Never stall on an NPC who 'hasn't come yet'.`, true);
  }
  const rep = repeatedPhrases(state.recent.slice(-8).map((r) => r.dm), [state.player.name]);
  const lint = state.recent.length ? voiceLint(state.recent.at(-1)!.dm, p.name) : [];
  const ending = (t: string) => t.trim().split(/(?<=[.!?”"])\s+/).at(-1)?.toLowerCase().replace(/[^\p{L} ]/gu, "").trim() ?? "";
  const endings = state.recent.slice(-10).map((r) => ending(r.dm)).filter((e) => e.split(" ").length >= 4);
  if (endings.length >= 2 && endings.slice(0, -1).includes(endings.at(-1)!)) lint.push(`the closing line repeats an earlier turn ("${clip(endings.at(-1)!, 80)}")`);
  if (s.moneyNotice) out.push(`MONEY LANDED AT MIDNIGHT (${clip(s.moneyNotice, 200)}): if the player's balance matters this scene, show it once in passing (a familiar's chime, a line on their lens); never pretend it was always there.`);
  if (lint.length) out.push(`LAST NARRATION BROKE THE VOICE RULES: ${lint.join("; ")}. Fix it this turn.`);
  if (state.mode.kind !== "creation" && state.recent.length >= 3 && !state.recent.slice(-3).some((r) => MIND_RE.test(r.dm))) {
    // never ask for the familiar when the story has it missing or broken
    const famGone = /familiar/i.test([...p.conditions, ...(s.canon ?? []).map((c) => c.fact)].filter((t) => /missing|lost|gone|stolen|broken|offline|silent|dead/i.test(t)).join(" ")) || !p.augments.some((a) => /familiar/i.test(a));
    out.push(`NO 2100 IN 3 TURNS: show the future this turn: a Mind or civic system speaking, ${famGone ? "" : "a familiar's aside, "}a lens overlay, a drone, someone diving into a shard. Machines count, weigh and log; humans sign, taste, judge and care.`);
  }
  // paraphrased motifs: the same content word in most recent narrations ("lamp", "tea", "fig")
  {
    const recent6 = state.recent.slice(-6).map((r) => r.dm.toLowerCase());
    if (recent6.length >= 5) {
      const names = new Set([...p.name.toLowerCase().split(/\s+/), "you", "your", "their", "there", "which", "about", "into", "from", "with", "that", "this", "what", "when", "then", "they", "them", "just", "still", "back", "over", "says", "said", "like", "something", "someone", "voice", "hand", "hands", "eyes", "face", "head", "door", "room", "street", "cycles", "cycle", "time", "night", "morning", "work", "again", "other", "without", "before", "after", "where", "while", "under", "around", "through", "across", "against", "behind", "toward", "towards", "never", "first", "enough", "small", "little", "long", "already", "nothing", "anything", "everything"]);
      const counts = new Map<string, number>();
      for (const t of recent6) for (const w of new Set(t.match(/\p{L}{4,}/gu) ?? [])) if (!names.has(w) && !STOPWORDS.has(w)) counts.set(w, (counts.get(w) ?? 0) + 1);
      const motifs = [...counts].filter(([, n]) => n >= 5).map(([w]) => w).slice(0, 6);
      if (motifs.length) out.push(`OVERUSED MOTIFS (in ${recent6.length >= 6 ? "5-6 of the last 6" : "most recent"} narrations): ${motifs.join(", ")}. Leave them out this turn; find new details.`);
    }
  }
  if (rep.length) out.push(`STOP REPEATING these phrases/motifs from recent turns: ${rep.map((r) => `"${r}"`).join(", ")}`);
  // Pacing
  if (s.tension >= 8) out.push(`PACING: tension ${s.tension.toFixed(1)}/10 — give the player a breather or a win soon.`);
  else if (s.quiet >= 4 && s.tension < 6 && s.quiet % 3 === 1)
    // every third quiet turn, not every turn: give the DM room to set it up
    push(8, `PACING: ${s.quiet} quiet turns, tension ${s.tension.toFixed(1)}/10 — make the world intrude: ${pull < 3 ? "on the player's own turf (a rival, a boss in a crisis, a customer with a problem, a friend in trouble)" : "a faction acts, a thread advances, a stranger arrives with a problem"}.`);
  else out.push(`PACING: tension ${Math.round(s.tension)}/10.`);

  const arcLabel = compassLabel(p.arc);
  if (state.mode.kind !== "creation") {
    out.push(`CHARACTER ARC: ${arcLabel} ${JSON.stringify(p.arc.compass)}${p.arc.moments.length ? `; recent defining moments: ${p.arc.moments.slice(-3).map((m) => clip(m, 160)).join(" | ")}` : ""}. People who knew them react to who they're becoming. Offer chances to keep going or to turn (redemption, temptation, a gray bargain), and never lock them into one alignment.`);
    const lastMoment = s.lastMomentTurn ?? 0;
    if (state.turn >= 6 && state.turn - lastMoment >= 6 && state.turn % 3 === 0) {
      const turnArc = arcShape(`${p.flags.ambition ?? ""} ${p.flags.creation_said ?? ""}`).turn;
      push(9, `${p.arc.moments.length ? "NO DEFINING CHOICE IN A WHILE" : "NO DEFINING CHOICE YET"}: within their own work, put a real moral choice on the table${turnArc ? " that tests the turn their ambition names (the old life pulls; the new one costs)" : ""} (cover for someone or not, collect from someone sympathetic, take the bribe, tell the truth at a cost). Let them choose; consequences follow either way; don't judge.`);
    }
  }
  const chosen = pushes.filter((x) => free || !x.needsFree).sort((a, b) => a.rank - b.rank).slice(0, MAX_PUSHES);
  if (chosen.length)
    out.push(`DIRECTOR'S PRIORITIES (at most ${MAX_PUSHES}; the player's action${free ? "" : ", TURN SCOPE and STAY PUT"} come first: work these in only where they fit what the player did):\n${chosen.map((x) => `- ${x.text}`).join("\n")}`);
  const tier = tierOf(p.renown, s.registry);
  out.push(`PLAYER STANDING: renown ${p.renown} (${tier.name}: ${tier.reach}). Frontier: ${Object.entries(p.frontier).map(([r, l]) => `${r} ${l}`).join(", ") || "surface only"} (every realm goes deeper forever). Factions revealed: ${Object.entries(s.reveals).map(([f, l]) => `${f}:L${l}`).join(", ") || "none beyond public (L0)"}.`);
  return out.join("\n");
}

function fmtGap(min: number) {
  return min >= 1440 ? `${Math.round(min / 144) / 10}d` : min >= 60 ? `${Math.round(min / 6) / 10}h` : `${min}m`;
}

function sign(n: number) {
  return n >= 0 ? `+${n}` : String(n);
}
