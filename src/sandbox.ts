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
import { COMPASS_AXES, REG_KINDS, clockString, compassLabel, register, repairState, tierOf, type CompassAxis, type RegKind, type Asset, type Clock, type GameState, type Occupation, type Thread } from "./state.js";
import { achieve } from "./planner.js";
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

export const START_LOCATION = "locations/saltgrave/ninefold-clinic.md";

/** Coerce a model-supplied number; throw a clear error instead of letting NaN or "5" corrupt state. */
export function toNum(v: unknown, what: string, opts: { min?: number; max?: number; int?: boolean } = {}): number {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  if (!Number.isFinite(n)) throw new Error(`${what} must be a number (got ${JSON.stringify(v)})`);
  let x = opts.int ? Math.round(n) : n;
  if (opts.min !== undefined && x < opts.min) throw new Error(`${what} must be >= ${opts.min} (got ${x})`);
  if (opts.max !== undefined) x = Math.min(opts.max, x);
  return x;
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
    n = toNum(n, "renown amount", { int: true });
    const before = tierOf(p.renown, sim.registry).tier;
    p.renown = Math.max(0, p.renown + n);
    const after = tierOf(p.renown, sim.registry);
    logs.push(`renown ${n >= 0 ? "+" : ""}${n} (${why}) -> ${p.renown}${after.tier !== before ? ` — TIER CHANGE: now ${after.name} (${after.reach})` : ""}`);
  };
  const time = (minutes: number) => {
    const r = passTime(state, toNum(minutes, "minutes", { min: 0, max: 90 * 1440 }));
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
      const d = toNum(days, "days", { min: 0, max: 90 });
      const r = time(d * 1440);
      world.append("journal.md", `- [${clockString(state.clock)}] downtime ${d}d: ${activity}`);
      return { now: clockString(state.clock), credits: p.credits, economy: r.ledger, worldEvents: r.fired.map((e) => `${e.id}: ${e.text}`) };
    },
    roll,
    check(stat: string, dc: number, mod = 0) {
      if (!sim.registry.stats[stat]) throw new Error(`unknown stat "${stat}"; stats: ${Object.keys(sim.registry.stats).join(", ")}. A new kind of ability? register('stats', {id, desc}) and set player.stats.${stat}`);
      dc = toNum(dc, "dc", { int: true });
      mod = toNum(mod, "mod", { int: true });
      const d = roll("d20").total;
      const total = d + (p.stats[stat] ?? 0) + mod;
      const success = d === 20 || (d !== 1 && total >= dc);
      logs.push(`check ${stat} dc${dc}: d20=${d} total=${total} -> ${success ? "SUCCESS" : "FAIL"}`);
      return { stat, dc, die: d, total, success, margin: total - dc, crit: d === 20, fumble: d === 1 };
    },
    damage(n: number, source = "something") {
      n = toNum(n, "damage", { min: 0, int: true });
      // Nobody dies before they exist: no death during character creation.
      const floor = state.mode.kind === "creation" ? 1 : 0;
      p.hp = Math.max(floor, p.hp - n);
      logs.push(`player took ${n} from ${source}, hp ${p.hp}/${p.maxHp}`);
      if (p.hp <= 0 && state.mode.kind !== "dead") state.mode = transition(state.mode, { type: "DIE", cause: String(source) });
      return p.hp;
    },
    heal(n: number) {
      n = toNum(n, "heal amount", { min: 0, int: true });
      if (state.mode.kind === "dead") throw new Error("the player is dead; use restore()");
      p.hp = Math.min(p.maxHp, p.hp + n);
      return p.hp;
    },
    give(name: string, qty = 1, notes?: string) {
      qty = toNum(qty, "give qty", { min: 1, int: true });
      if (!name) throw new Error("give: item needs a name");
      name = String(name);
      const it = findItem(name);
      if (it) {
        it.qty += qty;
        if (notes) it.notes = notes;
      } else p.inventory.push({ name, qty, ...(notes ? { notes } : {}) });
      logs.push(`+${qty} ${name}`);
    },
    take(name: string, qty = 1): boolean {
      qty = toNum(qty, "take qty", { min: 1, int: true });
      const it = findItem(name);
      if (!it || it.qty < qty) return false;
      it.qty -= qty;
      if (it.qty <= 0) p.inventory.splice(p.inventory.indexOf(it), 1);
      logs.push(`-${qty} ${name}`);
      return true;
    },
    has: (name: string, qty = 1) => (findItem(name)?.qty ?? 0) >= toNum(qty, "qty", { min: 1 }),
    pay(amount: number): boolean {
      amount = toNum(amount, "pay amount", { min: 0, int: true });
      if (p.credits < amount) return false;
      p.credits -= amount;
      logs.push(`paid ${amount} cyc`);
      return true;
    },
    earn(amount: number, why = "") {
      amount = toNum(amount, "earn amount", { min: 0, int: true });
      p.credits += amount;
      logs.push(`earned ${amount} cyc ${why}`);
    },
    rep(faction: string, delta: number) {
      if (!sim.registry.factions[faction]) {
        register(state, "factions", { id: faction, desc: "emerged in play" });
        logs.push(`new faction registered: ${faction} (give it a document at factions/${faction}.md and a clock)`);
      }
      delta = toNum(delta, "rep delta", { int: true });
      const v = (p.reputation[faction] ?? 0) + delta;
      p.reputation[faction] = Math.max(-3, Math.min(3, v));
      logs.push(`rep ${faction} -> ${p.reputation[faction]}`);
    },
    heat(jurisdiction: string, delta: number) {
      delta = toNum(delta, "heat delta", { int: true });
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
        rank: toNum(o.rank ?? prev?.rank ?? 0, "rank", { min: 0, max: 5, int: true }),
        wage: toNum(o.wage ?? prev?.wage ?? 0, "wage", { int: true }),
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
      if (typeof a === "string") throw new Error("asset: pass {name, kind, income, notes}, or asset(name, null) to remove");
      const v = a as Asset;
      if (!v || !v.name) throw new Error("asset needs a name");
      const i = p.assets.findIndex((x) => x.name === v.name);
      const rec = { name: String(v.name), kind: String(v.kind ?? "asset"), income: toNum(v.income ?? 0, "asset income", { int: true }), ...(v.notes ? { notes: String(v.notes) } : {}) };
      if (i >= 0) p.assets[i] = rec;
      else p.assets.push(rec);
      logs.push(`asset: ${JSON.stringify(rec)}`);
    },
    /** Move the player. The destination must exist — write it first. Tracks realm + exploration frontier. */
    move(path: string) {
      const key = world.canon(path);
      const body = world.read(key);
      if (body === null) throw new Error(`move: ${key} does not exist. write() the location first.`);
      p.location = key;
      const meta = frontmatter(body);
      const realm = meta.realm?.trim() || (/^M\d/i.test(String(meta.depth ?? "")) ? "manifold" : "physical");
      if (!sim.registry.realms[realm]) {
        register(state, "realms", { id: realm, desc: "discovered in play" });
        logs.push(`new realm discovered: ${realm}`);
        addRenown(10, `first to reach a new realm: ${realm}`);
      }
      p.realm = realm;
      // depth/layer: "-3", "M2", "3" -> how far from the surface of this realm (no upper limit)
      const level = Math.abs(parseInt(String(meta.depth ?? "").replace(/^M/i, ""), 10));
      if (Number.isFinite(level) && level > (p.frontier[realm] ?? 0)) {
        p.frontier[realm] = level;
        addRenown(4 * level, `new frontier: ${realm} level ${level}`);
      }
      world.append("journal.md", `- [${clockString(state.clock)}] arrived at ${key}`);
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
    /** The player struck out in a direction nobody listed: record it as a career branch. */
    branch(b: { direction: string; title: string; milestone: string; wage?: number; fits?: string }) {
      if (!b?.direction || !b.title) throw new Error("branch needs {direction, title, milestone}");
      if (!sim.career) {
        sim.career = { title: String(p.flags.ambition ?? b.title), position: { title: p.occupation?.title ?? "nobody yet", wage: p.occupation?.wage ?? 0, employer: p.occupation?.employer ?? "self" }, history: [], branches: [], firstRung: null };
      }
      const id = `b${sim.career.history.length + 1}-x${sim.career.branches.length + 1}`;
      sim.career.branches.push({ id, direction: String(b.direction), title: String(b.title), milestone: String(b.milestone ?? ""), wage: b.wage === undefined ? 0 : toNum(b.wage, "wage", { min: 0, int: true }), ...(b.fits ? { fits: String(b.fits) } : {}) });
      logs.push(`career branch added: ${id} ${b.direction}`);
      return id;
    },
    /** A career milestone was achieved (branch id or description): moves position, re-plans in the background. */
    grow(branchIdOrText: string) {
      if (!sim.career) throw new Error("no career yet; it is planned once the player's ambition is known (or use branch())");
      const b = achieve(state, String(branchIdOrText));
      const what = b ? `${b.title}: ${b.milestone}` : String(branchIdOrText);
      if (!b) sim.career.history.push(what);
      if (b) api.job({ title: b.title, wage: b.wage, rank: Math.min(5, (p.occupation?.rank ?? 0) + 1) });
      addRenown(4, `career step: ${b?.title ?? what}`);
      sim.replan = what;
      logs.push(`CAREER STEP: ${what} (new directions will be planned)`);
      return what;
    },
    /** A morally defining choice: record it and shift the compass (each axis -2..2 per moment). */
    arc(what: string, shifts: Partial<Record<CompassAxis, number>> = {}) {
      if (!what) throw new Error("arc needs a description of the choice");
      for (const [k, v] of Object.entries(shifts ?? {})) {
        if (!COMPASS_AXES.includes(k as CompassAxis)) throw new Error(`unknown compass axis "${k}"; axes: ${COMPASS_AXES.join(", ")}`);
        const d = Math.max(-2, Math.min(2, toNum(v, `arc shift ${k}`, { int: true })));
        p.arc.compass[k as CompassAxis] = Math.max(-5, Math.min(5, p.arc.compass[k as CompassAxis] + d));
      }
      p.arc.moments = [...p.arc.moments, `[${clockString(state.clock)}] ${what}`].slice(-20);
      logs.push(`arc: ${what} -> ${compassLabel(p.arc)} ${JSON.stringify(p.arc.compass)}`);
      return compassLabel(p.arc);
    },
    /**
     * Extend the world's open sets: factions, stats, threadKinds, realms,
     * sceneTypes, tiers. Every seeded list is a starting point, never the whole set.
     */
    register(kind: RegKind, e: { id: string; name?: string; desc?: string; meta?: Record<string, unknown> }) {
      if (!REG_KINDS.includes(kind)) throw new Error(`register: kind must be one of ${REG_KINDS.join(", ")}`);
      const r = register(state, kind, e, "dm");
      if (kind === "stats" && !(r.id in p.stats)) p.stats[r.id] = 0;
      if (kind === "factions" && !(r.id in p.reputation)) p.reputation[r.id] = 0;
      logs.push(`registered ${kind}: ${r.id}`);
      return r;
    },
    registry: (kind: RegKind) => Object.values(sim.registry[kind] ?? {}).map((e) => ({ id: e.id, name: e.name, desc: e.desc, origin: e.origin })),
    note: (text: string) => world.append("journal.md", `- [${clockString(state.clock)}] ${text}`),
    learn: (topic: string, text: string) => codex(topic, text),

    // ---- the Director: factions, clocks, threads, events ----------------
    get sim() {
      return sim;
    },
    /** Reveal a deeper layer (0-3) of a faction to the player, with what they learned. */
    reveal(faction: string, layer: number, what: string) {
      if (!sim.registry.factions[faction]) {
        register(state, "factions", { id: faction, desc: "revealed in play" });
        logs.push(`new faction registered: ${faction}`);
      }
      // Seed factions document layers L0-L3; truths can run deeper (L4+) when play uncovers them.
      layer = toNum(layer, "layer", { min: 0, max: 99, int: true });
      const f = sim.registry.factions[faction];
      if (layer > Number(f.meta?.maxLayer ?? 3)) f.meta = { ...f.meta, maxLayer: layer };
      const prev = sim.reveals[faction] ?? 0;
      if (layer > prev) {
        sim.reveals[faction] = layer;
        addRenown(layer * 2, `learned ${faction} L${layer}`);
      }
      codex(`${faction} — layer ${layer}`, what);
      return sim.reveals[faction];
    },
    clock(c: Partial<Clock> & { id: string; faction: string; name: string; segments: number; onFill: string }) {
      if (!c || !c.id || !c.faction || !c.name || !c.onFill) throw new Error("clock needs {id, faction, name, segments, onFill}");
      if (sim.clocks.some((x) => x.id === c.id && !x.done)) throw new Error(`clock ${c.id} already running`);
      const rec: Clock = {
        id: String(c.id),
        faction: String(c.faction),
        name: String(c.name),
        onFill: String(c.onFill),
        segments: toNum(c.segments, "segments", { min: 1, max: 20, int: true }),
        filled: 0,
        perDay: c.perDay === undefined ? 0.4 : toNum(c.perDay, "perDay", { min: 0, max: 10 }),
        visibility: c.visibility === "rumored" || c.visibility === "known" ? c.visibility : "hidden",
      };
      sim.clocks = sim.clocks.filter((x) => x.id !== c.id);
      sim.clocks.push(rec);
      logs.push(`clock started: ${rec.id} [${rec.faction}] ${rec.name} 0/${rec.segments}`);
      return rec;
    },
    /** Push a clock forward (player actions accelerate or sabotage faction plans: use negative n). */
    tick(id: string, n = 1) {
      n = toNum(n, "tick n", { int: true });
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
      if (t?.kind && !sim.registry.threadKinds[t.kind]) {
        register(state, "threadKinds", { id: t.kind, desc: "a kind of story that emerged in play", meta: { spotlight: "other", resolveRenown: 8 } });
        logs.push(`new thread kind registered: ${t.kind}`);
      }
      if (!t || !t.id || !t.title) throw new Error("thread needs {id, title, next}");
      if (sim.threads.some((x) => x.id === t.id)) throw new Error(`thread ${t.id} exists — use beat()`);
      const rec: Thread = { kind: "personal", status: "active", stage: 0, beats: [], involves: [], known: true, lastTurn: state.turn, ...t };
      sim.threads.push(rec);
      logs.push(`thread opened: ${rec.id} "${rec.title}"`);
      return rec;
    },
    /** Advance a thread: record what happened, set the next beat. */
    beat(id: string, happened: string, next?: string, opts: { known?: boolean } = {}) {
      const t = findThread(id);
      if (t.status === "resolved" || t.status === "failed") throw new Error(`thread ${id} is already ${t.status}; open a new thread to continue the story`);
      t.beats.push(`[${clockString(state.clock)}] ${happened}`);
      const spot = sim.registry.threadKinds[t.kind]?.meta?.spotlight === "path" ? ("path" as const) : ("other" as const);
      sim.spotlight = [...(sim.spotlight ?? []), spot].slice(-8);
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
      if (t.status === "resolved" || t.status === "failed") throw new Error(`thread ${id} is already ${t.status}`);
      t.status = status === "failed" ? "failed" : "resolved";
      t.beats.push(`[${clockString(state.clock)}] ${status.toUpperCase()}: ${outcome}`);
      addRenown(Number(sim.registry.threadKinds[t.kind]?.meta?.resolveRenown ?? 8), `${status} thread "${t.title}"`);
      return t;
    },
    /** Something happened in the world (DM-authored). */
    event: (text: string, source = "dm") => {
      if (!text) throw new Error("event needs text");
      return addEvent(state, String(source), String(text));
    },
    surface(id: string) {
      const e = sim.events.find((x) => x.id === id);
      if (!e) throw new Error(`no event ${id}`);
      e.surfaced = true;
      sim.quiet = 0;
      return e;
    },
    tension(delta: number) {
      delta = toNum(delta, "tension delta");
      sim.tension = Math.max(0, Math.min(10, sim.tension + delta));
      if (delta > 0) sim.quiet = 0;
      return sim.tension;
    },

    // ---- state machine -----------------------------------------------
    get mode() {
      return state.mode;
    },
    send(ev: GameEvent) {
      if (ev?.type === "RESTORE") throw new Error("use restore() to bring the player back (it applies debt and memory loss)");
      const before = state.mode.kind;
      if (ev?.type === "START_SCENE" && ev.sceneType && !sim.registry.sceneTypes[ev.sceneType]) {
        register(state, "sceneTypes", { id: ev.sceneType, desc: "a kind of scene that emerged in play" });
        logs.push(`new scene type registered: ${ev.sceneType} (describe how it runs with register('sceneTypes', {id, desc}))`);
      }
      state.mode = transition(state.mode, ev);
      if (state.mode.kind === "scene") state.mode.guidance = sim.registry.sceneTypes[state.mode.type]?.desc;
      logs.push(`mode ${before} -> ${state.mode.kind}`);
      if (ev.type === "START_COMBAT") api.tension(2);
      return state.mode;
    },
    restore() {
      state.mode = transition(state.mode, { type: "RESTORE" });
      p.restores += 1;
      p.hp = p.maxHp;
      p.debt += 1500 * p.restores;
      p.location = START_LOCATION;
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
  // The API is synchronous, so most DM code is too: run it as a plain
  // function (no microtasks; the vm timeout covers everything). Only code that
  // uses `await` runs async, with microtaskMode "afterEvaluate" so code after
  // an await is still inside the timeout.
  const isAsync = /\bawait\b/.test(code);
  const ctx = vm.createContext(Object.create(null), isAsync ? { microtaskMode: "afterEvaluate" } : {});
  for (const key of Object.keys(api)) {
    Object.defineProperty(ctx, key, Object.getOwnPropertyDescriptor(api, key)!);
  }
  try {
    const src = isAsync
      ? `(async () => {\n${code}\n})().then((v) => { globalThis.__done = { ok: true, v }; }, (e) => { globalThis.__done = { ok: false, e }; });`
      : `try { globalThis.__done = { ok: true, v: (function () {\n${code}\n})() }; } catch (e) { globalThis.__done = { ok: false, e }; }`;
    new vm.Script(src, { filename: "dm.js" }).runInContext(ctx, { timeout: timeoutMs });
    const done = (ctx as { __done?: { ok: boolean; v?: unknown; e?: unknown } }).__done;
    if (!done) throw new Error("code awaited something that never resolved (the game API is synchronous; no timers or network)");
    if (!done.ok) throw done.e;
    const value = done.v;
    sanitize(state);
    const parts = [];
    if (logs.length) parts.push(`logs:\n${logs.join("\n")}`);
    if (value !== undefined) parts.push(`return:\n${truncate(safeJson(value))}`);
    const pl = state.player;
    parts.push(`state: mode=${state.mode.kind} hp=${pl.hp}/${pl.maxHp} cycles=${pl.credits} loc=${pl.location} time=${clockString(state.clock)} renown=${pl.renown}`);
    return { ok: true, output: parts.join("\n\n") };
  } catch (err) {
    sanitize(state);
    const msg = err && typeof err === "object" && "message" in err ? `${(err as Error).name ?? "Error"}: ${(err as Error).message}` : String(err);
    return { ok: false, output: `ERROR ${msg}${logs.length ? `\n\nlogs before error:\n${logs.join("\n")}` : ""}` };
  }
}

function safeJson(v: unknown): string {
  try {
    return JSON.stringify(v, null, 1) ?? String(v);
  } catch {
    return String(v);
  }
}

function sanitize(state: GameState) {
  repairState(state, { location: START_LOCATION });
  // Mode invariants: hp 0 outside creation means dead.
  if (state.player.hp <= 0 && state.mode.kind !== "dead" && state.mode.kind !== "creation") state.mode = { kind: "dead", cause: "wounds" };
  if (state.mode.kind === "creation" && state.player.hp <= 0) state.player.hp = 1;
}

function truncate(s: string, n = 6000) {
  return s.length > n ? s.slice(0, n) + `\n...[truncated ${s.length - n} chars]` : s;
}
