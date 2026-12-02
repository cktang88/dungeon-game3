/**
 * Code mode: one tool, run_code. The DM writes JavaScript against this game
 * API — world store, dice, player, the Director's clocks/threads/events, life
 * paths — and batches a whole turn of bookkeeping into one call.
 *
 * node:vm is NOT a security boundary. It gives the model a clean scope and a
 * CPU timeout; the code comes from the DM model of a local single-player game,
 * and all persistence goes through World/GameState.
 */
import vm from "node:vm";
import { addEvent, passTime } from "./director.js";
import { transition, type GameEvent } from "./machine.js";
import { FACTIONS, STATS, clockString, tierOf, type Asset, type Clock, type GameState, type Occupation, type Stat, type Thread } from "./state.js";
import { frontmatter, type World } from "./world.js";

export interface RunResult {
  ok: boolean;
  output: string;
}

const DICE = /^\s*(\d*)d(\d+)\s*([+-]\s*\d+)?\s*$/i;

export function roll(expr: string): { total: number; rolls: number[]; expr: string } {
  const m = DICE.exec(expr);
  if (!m) throw new Error(`bad dice expression "${expr}" (use e.g. "d20", "2d6+1")`);
  const n = Math.min(100, Number(m[1] || 1));
  const sides = Number(m[2]);
  const mod = m[3] ? Number(m[3].replace(/\s/g, "")) : 0;
  const rolls = Array.from({ length: n }, () => 1 + Math.floor(Math.random() * sides));
  return { total: rolls.reduce((a, b) => a + b, 0) + mod, rolls, expr };
}

export function makeApi(world: World, state: GameState, logs: string[]) {
  const p = state.player;
  const sim = state.sim;
  const fmt = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v, null, 1));
  const findItem = (name: string) => p.inventory.find((i) => i.name.toLowerCase() === String(name).toLowerCase());
  const findThread = (id: string) => {
    const t = sim.threads.find((x) => x.id === id);
    if (!t) throw new Error(`no thread "${id}". Threads: ${sim.threads.map((x) => x.id).join(", ")}`);
    return t;
  };
  const codex = (heading: string, text: string) => world.append("codex.md", `- **${heading}** (${clockString(state.clock)}): ${text}`);
  const addRenown = (n: number, why: string) => {
    const before = tierOf(p.renown).tier;
    p.renown = Math.max(0, p.renown + n);
    const after = tierOf(p.renown);
    logs.push(`renown ${n >= 0 ? "+" : ""}${n} (${why}) -> ${p.renown}${after.tier !== before ? ` — TIER CHANGE: now ${after.name} (${after.reach})` : ""}`);
  };
  const time = (minutes: number) => {
    const r = passTime(state, minutes);
    for (const e of r.fired) logs.push(`WORLD EVENT ${e.id} fired [${e.source}]: ${e.text}`);
    for (const l of r.ledger) logs.push(`economy ${l}`);
    return r;
  };

  const api = {
    // ---- world store ---------------------------------------------------
    read: (path: string) => world.read(path),
    section: (path: string, heading: string) => world.section(path, heading),
    exists: (path: string) => world.exists(path),
    ls: (dir = "") => world.ls(dir),
    grep: (pattern: string, opts?: { dir?: string; ignoreCase?: boolean; max?: number }) => world.grep(pattern, opts),
    search: (query: string, opts?: { type?: string; dir?: string; limit?: number }) => world.search(query, opts),
    links: (path: string) => world.links(path),
    write: (path: string, markdown: string) => world.write(path, markdown),
    append: (path: string, text: string) => world.append(path, text),
    patch: (path: string, find: string, replace: string) => world.patch(path, find, replace),

    // ---- player ----------------------------------------------------------
    player: p,
    advance(minutes: number) {
      time(minutes);
      return clockString(state.clock);
    },
    /** Time-skip for work, study, travel, recovery: days pass, economy and world clocks tick. */
    downtime(days: number, activity: string) {
      const d = Math.max(0, Math.min(90, days));
      const r = time(d * 1440);
      world.append("journal.md", `- [${clockString(state.clock)}] downtime ${d}d: ${activity}`);
      return { now: clockString(state.clock), credits: p.credits, economy: r.ledger, worldEvents: r.fired.map((e) => `${e.id}: ${e.text}`) };
    },
    roll,
    check(stat: Stat, dc: number, mod = 0) {
      if (!STATS.includes(stat)) throw new Error(`unknown stat "${stat}"; stats: ${STATS.join(", ")}`);
      const d = roll("d20").total;
      const total = d + (p.stats[stat] ?? 0) + mod;
      const success = d === 20 || (d !== 1 && total >= dc);
      logs.push(`check ${stat} dc${dc}: d20=${d} total=${total} -> ${success ? "SUCCESS" : "FAIL"}`);
      return { stat, dc, die: d, total, success, margin: total - dc, crit: d === 20, fumble: d === 1 };
    },
    damage(n: number, source = "something") {
      p.hp = Math.max(0, p.hp - Math.max(0, Math.round(n)));
      logs.push(`player took ${n} from ${source}, hp ${p.hp}/${p.maxHp}`);
      if (p.hp <= 0 && state.mode.kind !== "dead") state.mode = transition(state.mode, { type: "DIE", cause: source });
      return p.hp;
    },
    heal(n: number) {
      p.hp = Math.min(p.maxHp, p.hp + Math.max(0, Math.round(n)));
      return p.hp;
    },
    give(name: string, qty = 1, notes?: string) {
      if (!(qty > 0)) throw new Error("give: qty must be > 0 (use take() to remove items)");
      const it = findItem(name);
      if (it) {
        it.qty += qty;
        if (notes) it.notes = notes;
      } else p.inventory.push({ name, qty, ...(notes ? { notes } : {}) });
      logs.push(`+${qty} ${name}`);
    },
    take(name: string, qty = 1): boolean {
      const it = findItem(name);
      if (!it || it.qty < qty) return false;
      it.qty -= qty;
      if (it.qty <= 0) p.inventory.splice(p.inventory.indexOf(it), 1);
      logs.push(`-${qty} ${name}`);
      return true;
    },
    has: (name: string, qty = 1) => (findItem(name)?.qty ?? 0) >= qty,
    pay(amount: number): boolean {
      if (p.credits < amount) return false;
      p.credits -= amount;
      logs.push(`paid ${amount} cyc`);
      return true;
    },
    earn(amount: number, why = "") {
      p.credits += Math.max(0, Math.round(amount));
      logs.push(`earned ${amount} cyc ${why}`);
    },
    rep(faction: string, delta: number) {
      const v = (p.reputation[faction] ?? 0) + delta;
      p.reputation[faction] = Math.max(-3, Math.min(3, v));
      logs.push(`rep ${faction} -> ${p.reputation[faction]}`);
    },
    heat(jurisdiction: string, delta: number) {
      const v = Math.max(0, Math.min(5, (p.heat[jurisdiction] ?? 0) + delta));
      if (v === 0) delete p.heat[jurisdiction];
      else p.heat[jurisdiction] = v;
      logs.push(`heat ${jurisdiction} -> ${v}`);
    },
    renown: (n: number, why: string) => addRenown(n, why),
    /** Set or update the player's life path. job(null) = unemployed. */
    job(o: Partial<Occupation> | null) {
      if (o === null) {
        p.occupation = null;
        logs.push("occupation cleared");
        return null;
      }
      const prev = p.occupation;
      p.occupation = {
        path: String(o.path ?? prev?.path ?? "freelance"),
        title: String(o.title ?? prev?.title ?? "freelancer"),
        employer: String(o.employer ?? prev?.employer ?? "self"),
        rank: Math.max(0, Math.min(5, Number(o.rank ?? prev?.rank ?? 0))),
        wage: Math.round(Number(o.wage ?? prev?.wage ?? 0)),
      };
      if (prev && p.occupation.rank > prev.rank) addRenown(3 * p.occupation.rank, `promoted to ${p.occupation.title}`);
      logs.push(`occupation: ${JSON.stringify(p.occupation)}`);
      return p.occupation;
    },
    /** Add or update an asset by name; asset(name, null) removes it. */
    asset(a: Asset | string, remove?: null) {
      if (typeof a === "string" && remove === null) {
        p.assets = p.assets.filter((x) => x.name !== a);
        logs.push(`asset removed: ${a}`);
        return;
      }
      const v = a as Asset;
      const i = p.assets.findIndex((x) => x.name === v.name);
      const rec = { name: String(v.name), kind: String(v.kind ?? "asset"), income: Math.round(Number(v.income ?? 0)), ...(v.notes ? { notes: v.notes } : {}) };
      if (i >= 0) p.assets[i] = rec;
      else p.assets.push(rec);
      logs.push(`asset: ${JSON.stringify(rec)}`);
    },
    /** Move the player. The destination must exist — write it first. Tracks realm + exploration frontier. */
    move(path: string) {
      const body = world.read(path);
      if (body === null) throw new Error(`move: ${path} does not exist. write() the location first.`);
      p.location = path;
      const meta = frontmatter(body);
      if (meta.realm === "manifold" || meta.realm === "physical") p.realm = meta.realm;
      const depth = parseInt(String(meta.depth ?? "").replace(/^M/i, ""), 10);
      if (!Number.isNaN(depth)) {
        if (p.realm === "manifold" && depth > p.frontier.layer) {
          p.frontier.layer = depth;
          addRenown(4 * depth, `first to reach Manifold layer M${depth}`);
        } else if (p.realm === "physical" && depth < p.frontier.depth) {
          p.frontier.depth = depth;
          addRenown(4 * -depth, `first descent to depth ${depth}`);
        }
      }
      world.append("journal.md", `- [${clockString(state.clock)}] arrived at ${path}`);
      return body;
    },
    clue(id: string, text: string) {
      const isNew = !(id in p.clues);
      p.clues[id] = text;
      if (isNew) {
        world.append("clues.md", `- **${id}** (${clockString(state.clock)}): ${text}`);
        addRenown(1, "uncovered a clue");
      }
      logs.push(`clue ${isNew ? "FOUND" : "updated"}: ${id}`);
      return isNew;
    },
    note: (text: string) => world.append("journal.md", `- [${clockString(state.clock)}] ${text}`),
    learn: (topic: string, text: string) => codex(topic, text),

    // ---- the Director: factions, clocks, threads, events ----------------
    get sim() {
      return sim;
    },
    /** Reveal a deeper layer (0-3) of a faction to the player, with what they learned. */
    reveal(faction: string, layer: number, what: string) {
      if (!FACTIONS.includes(faction as (typeof FACTIONS)[number]) && !world.exists(`factions/${faction}.md`)) {
        logs.push(`(note: "${faction}" is not a seeded faction id — fine if you created it as factions/${faction}.md)`);
      }
      const prev = sim.reveals[faction] ?? 0;
      if (layer > prev) {
        sim.reveals[faction] = Math.min(3, layer);
        addRenown(layer * 2, `learned ${faction} L${layer}`);
      }
      codex(`${faction} — layer ${layer}`, what);
      return sim.reveals[faction];
    },
    clock(c: Partial<Clock> & { id: string; faction: string; name: string; segments: number; onFill: string }) {
      if (sim.clocks.some((x) => x.id === c.id && !x.done)) throw new Error(`clock ${c.id} already running`);
      const rec: Clock = { filled: 0, perDay: 0.4, visibility: "hidden", ...c };
      sim.clocks = sim.clocks.filter((x) => x.id !== c.id);
      sim.clocks.push(rec);
      logs.push(`clock started: ${rec.id} [${rec.faction}] ${rec.name} 0/${rec.segments}`);
      return rec;
    },
    /** Push a clock forward (player actions accelerate or sabotage faction plans: use negative n). */
    tick(id: string, n = 1) {
      const c = sim.clocks.find((x) => x.id === id && !x.done);
      if (!c) throw new Error(`no running clock "${id}". Running: ${sim.clocks.filter((x) => !x.done).map((x) => x.id).join(", ")}`);
      c.filled = Math.max(0, Math.min(c.segments, c.filled + n));
      logs.push(`clock ${id} ${c.filled}/${c.segments}`);
      if (c.filled >= c.segments) {
        c.done = true;
        const ev = addEvent(state, c.id, c.onFill);
        logs.push(`WORLD EVENT ${ev.id} fired: ${ev.text}`);
      }
      return c;
    },
    thread(t: Partial<Thread> & { id: string; title: string; next: string }) {
      if (sim.threads.some((x) => x.id === t.id)) throw new Error(`thread ${t.id} exists — use beat()`);
      const rec: Thread = { kind: "personal", status: "active", stage: 0, beats: [], involves: [], known: true, lastTurn: state.turn, ...t };
      sim.threads.push(rec);
      logs.push(`thread opened: ${rec.id} "${rec.title}"`);
      return rec;
    },
    /** Advance a thread: record what happened, set the next beat. */
    beat(id: string, happened: string, next?: string, opts: { known?: boolean } = {}) {
      const t = findThread(id);
      t.beats.push(`[${clockString(state.clock)}] ${happened}`);
      t.stage += 1;
      t.lastTurn = state.turn;
      t.status = "active";
      if (next) t.next = next;
      if (opts.known !== undefined) t.known = opts.known;
      sim.quiet = 0;
      sim.tension = Math.min(10, sim.tension + 0.5);
      logs.push(`thread ${id} -> stage ${t.stage}`);
      return t;
    },
    resolve(id: string, outcome: string, status: "resolved" | "failed" = "resolved") {
      const t = findThread(id);
      t.status = status;
      t.beats.push(`[${clockString(state.clock)}] ${status.toUpperCase()}: ${outcome}`);
      addRenown(t.kind === "spine" ? 25 : 8, `${status} thread "${t.title}"`);
      return t;
    },
    /** Something happened in the world (DM-authored). */
    event: (text: string, source = "dm") => addEvent(state, source, text),
    surface(id: string) {
      const e = sim.events.find((x) => x.id === id);
      if (!e) throw new Error(`no event ${id}`);
      e.surfaced = true;
      sim.quiet = 0;
      return e;
    },
    tension(delta: number) {
      sim.tension = Math.max(0, Math.min(10, sim.tension + delta));
      if (delta > 0) sim.quiet = 0;
      return sim.tension;
    },

    // ---- state machine -----------------------------------------------
    get mode() {
      return state.mode;
    },
    send(ev: GameEvent) {
      const before = state.mode.kind;
      state.mode = transition(state.mode, ev);
      logs.push(`mode ${before} -> ${state.mode.kind}`);
      if (ev.type === "START_COMBAT") api.tension(2);
      return state.mode;
    },
    restore() {
      state.mode = transition(state.mode, { type: "RESTORE" });
      p.restores += 1;
      p.hp = p.maxHp;
      p.debt += 1500 * p.restores;
      p.location = "locations/saltgrave/ninefold-clinic.md";
      p.realm = "physical";
      const lost = Object.keys(p.clues);
      const forgotten = lost.length ? lost[Math.floor(Math.random() * lost.length)] : null;
      if (forgotten) delete p.clues[forgotten];
      p.conditions.push(`restored from backup x${p.restores}`);
      time(60 * 12);
      return { debt: p.debt, forgottenClue: forgotten };
    },

    // ---- helpers -------------------------------------------------------
    get time() {
      return clockString(state.clock);
    },
    pick: <T,>(xs: T[]): T => xs[Math.floor(Math.random() * xs.length)],
    slug: (s: string) =>
      String(s)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, ""),
    console: { log: (...a: unknown[]) => logs.push(a.map(fmt).join(" ")) },
  };
  return api;
}

export async function runCode(code: string, world: World, state: GameState, timeoutMs = 3000): Promise<RunResult> {
  const logs: string[] = [];
  const api = makeApi(world, state, logs);
  const ctx = vm.createContext(Object.create(null));
  for (const key of Object.keys(api)) {
    const desc = Object.getOwnPropertyDescriptor(api, key)!;
    Object.defineProperty(ctx, key, desc);
  }
  try {
    const script = new vm.Script(`(async () => {\n${code}\n})()`, { filename: "dm.js" });
    const promise = script.runInContext(ctx, { timeout: timeoutMs }) as Promise<unknown>;
    let timer: NodeJS.Timeout | undefined;
    const value = await Promise.race([
      promise,
      new Promise((_, rej) => (timer = setTimeout(() => rej(new Error("async timeout")), timeoutMs))),
    ]).finally(() => clearTimeout(timer));
    sanitize(state);
    const parts = [];
    if (logs.length) parts.push(`logs:\n${logs.join("\n")}`);
    if (value !== undefined) parts.push(`return:\n${truncate(JSON.stringify(value, null, 1) ?? String(value))}`);
    const pl = state.player;
    parts.push(`state: mode=${state.mode.kind} hp=${pl.hp}/${pl.maxHp} cycles=${pl.credits} loc=${pl.location} time=${clockString(state.clock)} renown=${pl.renown}`);
    return { ok: true, output: parts.join("\n\n") };
  } catch (err) {
    sanitize(state);
    const msg = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    return { ok: false, output: `ERROR ${msg}${logs.length ? `\n\nlogs before error:\n${logs.join("\n")}` : ""}` };
  }
}

function sanitize(state: GameState) {
  const p = state.player;
  const num = (v: unknown, d: number) => (Number.isFinite(Number(v)) ? Number(v) : d);
  p.maxHp = Math.max(1, num(p.maxHp, 10));
  p.hp = Math.min(p.maxHp, Math.max(0, num(p.hp, p.maxHp)));
  p.credits = Math.max(0, Math.round(num(p.credits, 0)));
  p.debt = Math.max(0, Math.round(num(p.debt, 0)));
  p.renown = Math.max(0, Math.round(num(p.renown, 0)));
  for (const s of STATS) p.stats[s] = Math.max(-2, Math.min(5, Math.round(num(p.stats?.[s], 0))));
  if (!Array.isArray(p.inventory)) p.inventory = [];
  p.inventory = p.inventory
    .filter((i) => i && typeof i.name === "string")
    .map((i) => ({ ...i, qty: Math.round(num(i.qty, 1)) }))
    .filter((i) => i.qty > 0);
  for (const k of ["augments", "conditions", "assets"] as const) if (!Array.isArray(p[k])) (p as unknown as Record<string, unknown[]>)[k] = [];
  if (p.hp <= 0 && state.mode.kind !== "dead") state.mode = { kind: "dead", cause: "wounds" };
}

function truncate(s: string, n = 6000) {
  return s.length > n ? s.slice(0, n) + `\n...[truncated ${s.length - n} chars]` : s;
}
