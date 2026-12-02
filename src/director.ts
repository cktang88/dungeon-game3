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
import { clockString, compassLabel, tierOf, type GameState, type WorldEvent } from "./state.js";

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
  for (const c of state.sim.clocks) {
    if (c.done) continue;
    const expected = c.perDay * elapsedDays;
    let ticks = Math.floor(expected);
    if (rand() < expected - ticks) ticks++;
    if (!ticks) continue;
    c.filled = Math.min(c.segments, c.filled + ticks);
    if (c.filled >= c.segments) {
      c.done = true;
      report.fired.push(addEvent(state, c.id, c.onFill));
    }
  }

  // Daily economy, once per midnight crossed.
  const p = state.player;
  for (let d = 0; d < days; d++) {
    let delta = DIVIDEND_PER_DAY;
    const parts = [`dividend +${DIVIDEND_PER_DAY}`];
    if (p.occupation && p.occupation.wage) {
      delta += p.occupation.wage;
      parts.push(`${p.occupation.title} ${sign(p.occupation.wage)}`);
    }
    for (const a of p.assets) {
      if (!a.income) continue;
      delta += a.income;
      parts.push(`${a.name} ${sign(a.income)}`);
    }
    if (p.debt > 0) {
      const interest = Math.ceil(p.debt * 0.01);
      p.debt += interest;
      parts.push(`debt interest +${interest} owed`);
    }
    p.credits = Math.max(0, p.credits + delta);
    report.ledger.push(`Day ${before + d + 1}: ${parts.join(", ")} = ${sign(delta)} cyc`);
  }
  return report;
}

export function addEvent(state: GameState, source: string, text: string): WorldEvent {
  const ev: WorldEvent = { id: `ev${state.sim.nextId++}`, when: clockString(state.clock), source, text, surfaced: false };
  state.sim.events.push(ev);
  if (state.sim.events.length > 60) state.sim.events.splice(0, state.sim.events.length - 60);
  state.sim.tension = Math.min(10, state.sim.tension + 1);
  return ev;
}

/** Minimum game time per turn, so the world never freezes in long scenes. */
export const MIN_MINUTES_PER_TURN = 12;

/**
 * Called after each DM turn: ensure time moves, give one faction a nudge
 * (the world keeps acting even when the player stays in one room), track
 * scene length, decay tension.
 */
export function afterTurn(state: GameState, minutesThisTurn: number, rand: () => number = Math.random): TickReport | null {
  const s = state.sim;
  s.quiet += 1;
  s.tension = Math.max(0, s.tension - 0.5);
  if (s.sceneLoc === state.player.location) s.sceneTurns += 1;
  else {
    s.sceneLoc = state.player.location;
    s.sceneTurns = 1;
  }
  const report = minutesThisTurn < MIN_MINUTES_PER_TURN ? passTime(state, MIN_MINUTES_PER_TURN - minutesThisTurn, rand) : null;
  // Pulse: with 50% chance, one running clock (weighted by its rate) moves a step.
  const running = s.clocks.filter((c) => !c.done);
  if (running.length && rand() < 0.5) {
    const total = running.reduce((a, c) => a + c.perDay, 0);
    let r = rand() * total;
    const c = running.find((x) => (r -= x.perDay) <= 0) ?? running[0];
    c.filled += 1;
    s.offscreen.push(`${c.faction}: "${c.name}" advanced (${c.filled}/${c.segments})`);
    if (s.offscreen.length > 5) s.offscreen.shift();
    if (c.filled >= c.segments) {
      c.done = true;
      addEvent(state, c.id, c.onFill);
    }
  }
  return report;
}

/** 4-word phrases that recur across the last few narrations (to stop motif loops). */
export function repeatedPhrases(narrations: string[]): string[] {
  const seen = new Map<string, Set<number>>();
  narrations.forEach((n, i) => {
    const w = n.toLowerCase().replace(/[^a-z' ]+/g, " ").split(/\s+/).filter(Boolean);
    for (let k = 0; k + 4 <= w.length; k++) {
      const g = w.slice(k, k + 4).join(" ");
      if (/^(the|a|and|of|to|in|you|your|it|is) /.test(g) && /( the| a| and| of| to)$/.test(g)) continue;
      (seen.get(g) ?? seen.set(g, new Set()).get(g)!).add(i);
    }
  });
  return [...seen].filter(([, ix]) => ix.size >= 2).map(([g]) => g).slice(0, 6);
}

/** The per-turn brief injected into the DM's context. */
export function directorBrief(state: GameState): string {
  const s = state.sim;
  const p = state.player;
  const out: string[] = [];

  const pending = s.events.filter((e) => !e.surfaced).slice(-4);
  if (pending.length) {
    out.push("WORLD EVENTS not yet surfaced (bring one or two in naturally: news on a public surface, gossip, a message, a changed street, an NPC reacting; then call surface(id)):");
    for (const e of pending) out.push(`- ${e.id} [${e.when}, ${e.source}] ${e.text}`);
  }

  const ambition = s.threads.filter((t) => t.kind === "path" && t.status === "active");
  if (state.mode.kind !== "creation") {
    if (ambition.length) {
      out.push("SPOTLIGHT: THE PLAYER'S OWN GOALS (this is what they came to play; every scene should offer a concrete, attemptable step toward it; the mystery simmers in the background unless they pursue it):");
      const C = s.career;
      if (C) {
        out.push(`- CAREER (careers/current.md): now "${C.position.title}" (${C.position.employer}). It grows in whatever direction they play. Open directions:`);
        for (const b of C.branches) out.push(`    [${b.id}] ${b.direction} → ${b.title}: ${b.milestone}${b.fits ? ` (fits: ${b.fits})` : ""}`);
        out.push(`  These are suggestions, not rails. If the player heads somewhere unlisted, that IS their career: add it with branch({...}) and support it.`);
        if (C.firstRung) out.push(`- FIRST RUNG (offer it within the next turn or two): ${C.firstRung.who}, at ${C.firstRung.where}, offers: ${C.firstRung.task}`);
      }
      const recentBeats = s.spotlight ?? [];
      if (recentBeats.length >= 3 && recentBeats.slice(-3).every((k) => k === "other")) {
        out.push("- SPOTLIGHT BUDGET SPENT: the last beats all went to background threads. This turn belongs to the player's own path; tie any mystery content to their work, don't detour them.");
      }
      for (const t of ambition) {
        out.push(`- ${t.id} "${t.title}" stage ${t.stage} next: ${t.next}`);
        const idle = state.turn - t.lastTurn;
        if (idle >= 4) {
          out.push(`  AMBITION STALLED (${idle} turns without progress). This turn, put a concrete step in reach: a trial, a test task, a first job, a paid gig, a class, a sandbox to build in. If a gatekeeper refuses, they name exactly what would earn a yes, and it's doable now. When the player completes a step, beat("${t.id}", ...) and pay or promote them.`);
        }
      }
    } else {
      out.push("MISSING: no 'path' thread for the player's ambition. Open one now with thread({id:'ambition', kind:'path', title, next}) where next is a concrete first rung within reach (a person to see, a job to try, a place to go).");
    }
  }
  const threads = s.threads.filter((t) => t.status === "active" && t.kind !== "path");
  if (threads.length) {
    out.push("BACKGROUND THREADS (advance with beat(); the player only knows the ones marked known; if the player has declined a hook twice, let it simmer off-screen):");
    for (const t of threads.sort((a, b) => a.lastTurn - b.lastTurn).slice(0, 5)) {
      out.push(`- ${t.id} "${t.title}" (${t.kind}, stage ${t.stage}${t.known ? ", known" : ", unknown to player"}) next: ${t.next}`);
    }
  }
  if (s.offscreen.length) out.push(`RECENT OFF-SCREEN MOVES (foreshadow lightly; the player doesn't see these directly): ${s.offscreen.join("; ")}`);

  const hot = s.clocks.filter((c) => !c.done && c.filled / c.segments >= 0.6);
  if (hot.length) {
    out.push("CLOCKS NEAR FILLING (foreshadow them — signs, rumors, nervous NPCs):");
    for (const c of hot) out.push(`- ${c.id} [${c.faction}] ${c.name} ${c.filled}/${c.segments} (${c.visibility})`);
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
  if (s.sceneTurns >= 4) {
    out.push(`SCENE RUNNING LONG: ${s.sceneTurns} turns at ${state.player.location}. Cut forward now: resolve what's pending, let the player leave, time-skip, or have something arrive. Never stall on an NPC who 'hasn't come yet'.`);
  }
  const rep = repeatedPhrases(state.recent.slice(-3).map((r) => r.dm));
  if (rep.length) out.push(`STOP REPEATING these phrases/motifs from recent turns: ${rep.map((r) => `"${r}"`).join(", ")}`);
  // Pacing
  if (s.tension >= 8) out.push(`PACING: tension ${s.tension.toFixed(1)}/10 — give the player a breather or a win soon.`);
  else if (s.quiet >= 4 && s.tension < 4)
    out.push(`PACING: ${s.quiet} quiet turns, tension ${s.tension.toFixed(1)}/10 — make the world intrude: a faction acts, a thread advances, a stranger arrives with a problem.`);
  else out.push(`PACING: tension ${s.tension.toFixed(1)}/10.`);

  const arcLabel = compassLabel(p.arc);
  if (state.mode.kind !== "creation") {
    out.push(`CHARACTER ARC: ${arcLabel} ${JSON.stringify(p.arc.compass)}${p.arc.moments.length ? `; recent defining moments: ${p.arc.moments.slice(-3).join(" | ")}` : ""}. People who knew them react to who they're becoming. Offer chances to keep going or to turn (redemption, temptation, a gray bargain), and never lock them into one alignment.`);
  }
  const tier = tierOf(p.renown, s.registry);
  out.push(`PLAYER STANDING: renown ${p.renown} (${tier.name}: ${tier.reach}). Frontier: ${Object.entries(p.frontier).map(([r, l]) => `${r} ${l}`).join(", ") || "surface only"} (every realm goes deeper forever). Factions revealed: ${Object.entries(s.reveals).map(([f, l]) => `${f}:L${l}`).join(", ") || "none beyond public (L0)"}.`);
  return out.join("\n");
}

function sign(n: number) {
  return n >= 0 ? `+${n}` : String(n);
}
