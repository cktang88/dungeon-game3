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
import { clockString, tierOf, type GameState, type WorldEvent } from "./state.js";

export const DIVIDEND_PER_DAY = 20;

export interface TickReport {
  days: number;
  fired: WorldEvent[];
  ledger: string[]; // economy lines
}

/** Advance the clock by `minutes`, ticking faction clocks and the daily economy. */
export function passTime(state: GameState, minutes: number, rand: () => number = Math.random): TickReport {
  const m = Math.max(0, Math.round(minutes));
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

/** Called after each DM turn. */
export function afterTurn(state: GameState) {
  const s = state.sim;
  s.quiet += 1;
  s.tension = Math.max(0, s.tension - 0.5);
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

  const threads = s.threads.filter((t) => t.status === "active");
  if (threads.length) {
    out.push("ACTIVE THREADS (advance with beat(); the player only knows the ones marked known):");
    for (const t of threads.sort((a, b) => a.lastTurn - b.lastTurn).slice(0, 6)) {
      out.push(`- ${t.id} "${t.title}" (${t.kind}, stage ${t.stage}${t.known ? ", known" : ", unknown to player"}) next: ${t.next}`);
    }
  }

  const hot = s.clocks.filter((c) => !c.done && c.filled / c.segments >= 0.6);
  if (hot.length) {
    out.push("CLOCKS NEAR FILLING (foreshadow them — signs, rumors, nervous NPCs):");
    for (const c of hot) out.push(`- ${c.id} [${c.faction}] ${c.name} ${c.filled}/${c.segments} (${c.visibility})`);
  }
  const spent = s.clocks.filter((c) => c.done && !s.clocks.some((n) => !n.done && n.faction === c.faction));
  if (spent.length) {
    out.push(`FACTIONS WITH NO RUNNING CLOCK (their last move happened — give each a next move with clock({...})): ${[...new Set(spent.map((c) => c.faction))].join(", ")}`);
  }

  // Pacing
  if (s.tension >= 8) out.push(`PACING: tension ${s.tension.toFixed(1)}/10 — give the player a breather or a win soon.`);
  else if (s.quiet >= 4 && s.tension < 4)
    out.push(`PACING: ${s.quiet} quiet turns, tension ${s.tension.toFixed(1)}/10 — make the world intrude: a faction acts, a thread advances, a stranger arrives with a problem.`);
  else out.push(`PACING: tension ${s.tension.toFixed(1)}/10.`);

  const tier = tierOf(p.renown);
  out.push(`PLAYER STANDING: renown ${p.renown} (${tier.name}: ${tier.reach}). Frontier: depth ${p.frontier.depth}, Manifold layer M${p.frontier.layer}. Factions revealed: ${Object.entries(s.reveals).map(([f, l]) => `${f}:L${l}`).join(", ") || "none beyond public (L0)"}.`);
  return out.join("\n");
}

function sign(n: number) {
  return n >= 0 ? `+${n}` : String(n);
}
