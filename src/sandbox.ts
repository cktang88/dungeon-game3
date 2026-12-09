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
// DM code runs in a vm context, but every API function and object it gets
// comes from the host realm, and host fn.constructor is the host's Function: a
// model coaxed by a player ("read.constructor.constructor('return process')()",
// even spelled 'con'+'structor') could reach process. While DM code runs
// (synchronously, microtasks included), the host's function constructors are
// swapped for a thrower, so no reference to them is reachable at all.
const FN_PROTOS = [
  Function.prototype,
  Object.getPrototypeOf(async function () {}),
  Object.getPrototypeOf(function* () {}),
  Object.getPrototypeOf(async function* () {}),
] as Array<{ constructor: unknown }>;
function sealed<T>(fn: () => T): T {
  const saved = FN_PROTOS.map((p) => Object.getOwnPropertyDescriptor(p, "constructor")!);
  const blocked = function () {
    throw new Error("refused: code generation isn't available to game code");
  };
  for (const p of FN_PROTOS) Object.defineProperty(p, "constructor", { value: blocked, writable: false, configurable: true });
  try {
    return fn();
  } finally {
    FN_PROTOS.forEach((p, i) => Object.defineProperty(p, "constructor", saved[i]));
  }
}
/** Defense in depth, and a clear error for the model: reflective escape hatches are never needed by game code. */
const FORBIDDEN_CODE = /\b(__proto__|prepareStackTrace|captureStackTrace|getPrototypeOf|setPrototypeOf|__defineGetter__|__lookupGetter__)\b|\bprocess\s*\.|\brequire\s*\(|\bimport\s*\(/;
import { addEvent, passTime } from "./director.js";
import { sameAs, tagCanonPerson } from "./people.js";
import { resolveEntity, setAttribute } from "./attrs.js";
import { transition, type GameEvent } from "./machine.js";
import { WEEKDAYS, weekday, COMPASS_AXES, REG_KINDS, addCanon, retireCanon, clockString, compassLabel, hasOwn, normId, regGet, register, repairState, tierOf, type CompassAxis, type RegKind, type Asset, type Clock, type GameState, type Occupation, type Thread } from "./state.js";
import { achieve, writeCareerDoc } from "./planner.js";
import { frontmatter, type World } from "./world.js";
import { searchStory } from "./story.js";

/** The parts of sim that are the story record: derived from the log, changed only through recorded mutators. */
const STORY_KEYS = new Set(["canon", "chronicle", "timeline", "beats", "spot", "hooks", "ops"]);
/**
 * sim as the DM's code sees it: everything readable, the story record read-only
 * (a frozen copy), so no code can change it without the change being recorded in
 * the story log. The rest of sim (factions, clocks, threads...) stays writable.
 */
function storyGuard<T extends object>(sim: T): T {
  const refuse = (k: string) => {
    throw new Error(`sim.${k} is the story record, kept from the story log: change it through the API (canon(), unfact(), the clock, decide()), never directly.`);
  };
  return new Proxy(sim, {
    get(t, k, r) {
      const v = Reflect.get(t, k, r);
      return typeof k === "string" && STORY_KEYS.has(k) && v && typeof v === "object" ? deepFreeze(structuredClone(v)) : v;
    },
    set(t, k, v, r) {
      if (typeof k === "string" && STORY_KEYS.has(k)) refuse(k);
      return Reflect.set(t, k, v, r);
    },
    deleteProperty(t, k) {
      if (typeof k === "string" && STORY_KEYS.has(k)) refuse(k);
      return Reflect.deleteProperty(t, k);
    },
    defineProperty(t, k, d) {
      if (typeof k === "string" && STORY_KEYS.has(k)) refuse(k);
      return Reflect.defineProperty(t, k, d);
    },
  });
}

const STORY_VIEW = "story/ documents are generated from the story log every turn: read them, but record changes through decide() and the API (canon(), clock, ...), never by editing the view.";

export interface RunResult {
  ok: boolean;
  output: string;
}

const DICE = /^\s*(\d*)d(\d+)\s*([+-]\s*\d+)?\s*$/i;

/**
 * The turn's dice: a seeded stream whose position lives in the game state. A
 * run that throws is rolled back WITH the stream position, so "fix and retry"
 * gets the same dice: an error can't be used to re-roll a failure.
 */
export function diceStream(state: GameState): () => number {
  return () => {
    const d = (state.sim.dice ??= { seed: (Math.random() * 2 ** 32) >>> 0, n: 0 });
    d.n += 1;
    // mulberry32 over (seed, n)
    let t = (d.seed + Math.imul(d.n, 0x9e3779b9)) >>> 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function roll(expr: string, rand: () => number = Math.random): { total: number; rolls: number[]; expr: string } {
  const m = DICE.exec(expr);
  if (!m) throw new Error(`bad dice expression "${expr}" (use e.g. "d20", "2d6+1")`);
  const n = Math.min(100, Number(m[1] || 1));
  const sides = Number(m[2]);
  const mod = m[3] ? Number(m[3].replace(/\s/g, "")) : 0;
  const rolls = Array.from({ length: n }, () => 1 + Math.floor(rand() * sides));
  return { total: rolls.reduce((a, b) => a + b, 0) + mod, rolls, expr };
}

/** Most in-game time a single turn may skip (all advance()/downtime() calls together). */
export const TURN_TIME_BUDGET = 120 * 1440;
export const START_LOCATION = "locations/saltgrave/ninefold-clinic.md";

/** Coerce a model-supplied number; throw a clear error instead of letting NaN or "5" corrupt state. */
export function toNum(v: unknown, what: string, opts: { min?: number; max?: number; int?: boolean } = {}): number {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  if (!Number.isFinite(n)) throw new Error(`${what} must be a number (got ${typeof v === "number" ? String(v) : JSON.stringify(v) ?? String(v)})`);
  const x = opts.int ? Math.round(n) : n;
  if (opts.min !== undefined && x < opts.min) throw new Error(`${what} must be >= ${opts.min} (got ${x})`);
  if (opts.max !== undefined && x > opts.max) throw new Error(`${what} must be <= ${opts.max} (got ${x})`);
  return x;
}

export function makeApi(world: World, state: GameState, logs: string[]) {
  const p = state.player;
  const sim = state.sim;
  const fmt = (v: unknown) => (typeof v === "string" ? v : v instanceof Error || (v && typeof v === "object" && "message" in v && "name" in v) ? `${(v as Error).name}: ${(v as Error).message}` : safeJson(v));
  /** Actions a dead player can't take. */
  const alive = (what: string) => {
    if (state.mode.kind === "dead") throw new Error(`${what}(): the player is dead. restore() them first, or narrate the epitaph.`);
  };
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
  const dice = diceStream(state);
  const time = (minutes: number, force = false) => {
    const m = toNum(minutes, "minutes", { min: 0, max: 90 * 1440 });
    // one turn can't skip more than a season, however many calls it makes
    const spent = (state.sim.turnSpent ?? 0) + m;
    const cap = state.sim.turnCap;
    if (!force && cap != null && spent > cap)
      throw new Error(`time budget: the player's action this turn covers at most ${cap} minutes (${cap === 0 ? "it's a question, not an action: no time passes" : "they didn't ask to skip ahead, work a shift, travel or wait"}). Narrate only what they asked for, in that span, and end on a moment they can act in.`);
    if (spent > TURN_TIME_BUDGET) throw new Error(`time budget: one turn can skip at most ${TURN_TIME_BUDGET / 1440} days (this would make ${Math.round(spent / 1440)}). End the montage on a threshold and let the player act.`);
    state.sim.turnSpent = spent;
    const r = passTime(state, m);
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
    /** Search every turn played so far (the player's words and the narration): "T12: ...the [ladle] on the hook..." */
    recall: (words: string, limit = 6) => searchStory(world, String(words ?? ""), Math.max(1, Math.min(20, Number(limit) || 6))).map((r) => `T${r.turn}: ${r.snippet}`),
    write: (path: string, markdown: string) => {
      const key = world.canon(path);
      if (key.startsWith("story/")) throw new Error(STORY_VIEW);
      // one person, one document: "npcs/the-carer.md" for someone who is already npcs/odette-pell.md is refused
      if (key.startsWith("npcs/") && !world.exists(key) && !/^distinct_from:/m.test(String(markdown))) {
        const dup = sameAs(state, world, key, String(markdown ?? ""));
        if (dup) throw new Error(`write: ${key} looks like ${dup.id} (${dup.name}, "${dup.descriptor}"), who already has a document. Patch that one instead. If this really is someone else, give them their own name and add "distinct_from: ${dup.id}" to the frontmatter.`);
      }
      const written = world.write(path, markdown);
      // a person is more than a descriptor: the CAST block plays them from these every turn
      if (written.startsWith("npcs/")) {
        const md = String(markdown ?? "");
        const missing = [
          !/^descriptor:/im.test(md) && "descriptor: (front matter)",
          !/^(##\s*wants|wants:)/im.test(md) && "## Wants (what they're after today, and deeper)",
          !/^(##\s*fears|fears:)/im.test(md) && "## Fears",
          !/^(##\s*(knows|secrets?)|knows:|secrets?:)/im.test(md) && "## Knows / ## Secrets",
          !/^(##\s*voice|voice:)/im.test(md) && "voice: (how they talk, one line)",
        ].filter(Boolean);
        if (missing.length >= 2) logs.push(`(note: ${written} is thin. Give this person an inner life now with patch()/append(): ${missing.join(", ")}. Keep it consistent with what you've already shown of them.)`);
      }
      return written;
    },
    append: (path: string, text: string) => {
      if (world.canon(path).startsWith("story/")) throw new Error(STORY_VIEW);
      return world.append(path, text);
    },
    patch: (path: string, find: string, replace: string) => {
      if (world.canon(path).startsWith("story/")) throw new Error(STORY_VIEW);
      return world.patch(path, find, replace);
    },

    // ---- player ----------------------------------------------------------
    player: p,
    advance(minutes: number) {
      alive("advance");
      time(minutes);
      return clockString(state.clock);
    },
    /** Time-skip for work, study, travel, recovery: days pass, economy and world clocks tick. */
    downtime(days: number, activity: string) {
      alive("downtime");
      if (state.mode.kind === "combat") throw new Error("downtime() can't run in the middle of a fight; END_COMBAT first");
      const d = toNum(days, "days", { min: 0, max: 90 });
      const r = time(d * 1440);
      world.append("journal.md", `- [${clockString(state.clock)}] downtime ${d}d: ${String(activity ?? "").slice(0, 300)}`);
      return { now: clockString(state.clock), credits: p.credits, economy: r.ledger, worldEvents: r.fired.map((e) => `${e.id}: ${e.text}`) };
    },
    roll: (expr: string) => roll(expr, dice),
    check(stat: string, dc: number, mod = 0) {
      stat = normId(stat);
      if (!regGet(state, "stats", stat)) throw new Error(`unknown stat "${stat}"; stats: ${Object.keys(sim.registry.stats).join(", ")}. A new kind of ability? register('stats', {id, desc}) and set player.stats.${stat}`);
      dc = toNum(dc, "dc", { int: true });
      mod = toNum(mod, "mod", { int: true });
      const d = roll("d20", dice).total;
      // honest dice: no hidden bonus after failures (persistence doesn't buy success; the world gives a real answer instead)
      const total = d + (hasOwn(p.stats, stat) ? p.stats[stat] : 0) + mod;
      const success = d === 20 || (d !== 1 && total >= dc);
      sim.failStreak = success ? 0 : (sim.failStreak ?? 0) + 1;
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
    give(name: string | { name: string; qty?: number; notes?: string }, qty = 1, notes?: string) {
      alive("give");
      if (name && typeof name === "object") ({ name, qty = qty, notes = notes } = name as { name: string; qty?: number; notes?: string });
      if (typeof name !== "string" || !name.trim()) throw new Error("give(name, qty, notes): the item needs a name string");
      if (/^\s*[\d.,]+\s*(cyc|cycles?)\b|^\s*(cyc|cycles?)\s*$/i.test(name)) throw new Error("cycles are a balance, not an item: use earn()/pay()");
      qty = toNum(qty, "give qty", { min: 1, max: 1e6, int: true });
      name = name.trim().slice(0, 120);
      if (notes !== undefined) notes = String(notes).slice(0, 500);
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
      amount = toNum(amount, "pay amount", { min: 0, max: 1e12, int: true });
      if (p.credits < amount) return false;
      p.credits -= amount;
      logs.push(`paid ${amount} cyc`);
      return true;
    },
    earn(amount: number, why = "") {
      alive("earn");
      amount = toNum(amount, "earn amount", { min: 0, max: 1e9, int: true });
      p.credits += amount;
      logs.push(`earned ${amount} cyc ${why}`);
    },
    rep(faction: string, delta: number) {
      delta = toNum(delta, "rep delta", { int: true });
      faction = normId(faction);
      if (!faction) throw new Error("rep(factionId, delta): faction id required");
      if (!regGet(state, "factions", faction)) {
        register(state, "factions", { id: faction, desc: "emerged in play" }, "auto");
        logs.push(`new faction registered: ${faction} (give it a document at factions/${faction}.md and a clock)`);
      }
      const v = (hasOwn(p.reputation, faction) ? p.reputation[faction] : 0) + delta;
      p.reputation[faction] = Math.max(-3, Math.min(3, v));
      logs.push(`rep ${faction} -> ${p.reputation[faction]}`);
    },
    heat(jurisdiction: string, delta: number) {
      delta = toNum(delta, "heat delta", { int: true });
      jurisdiction = normId(jurisdiction);
      if (!jurisdiction) throw new Error("heat(jurisdiction, delta): jurisdiction id required");
      const v = Math.max(0, Math.min(5, (hasOwn(p.heat, jurisdiction) ? p.heat[jurisdiction] : 0) + delta));
      if (v === 0) delete p.heat[jurisdiction];
      else p.heat[jurisdiction] = v;
      logs.push(`heat ${jurisdiction} -> ${v}`);
    },
    renown: (n: number, why: string) => addRenown(n, why),
    /** Set or update the player's life path. job(null) = unemployed. */
    job(o: Partial<Occupation> | string | null) {
      if (typeof o === "string") o = { title: o };
      if (o !== null && (typeof o !== "object" || Array.isArray(o))) throw new Error("job({title, employer, wage}) or job(null)");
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
        wage: toNum(o.wage ?? prev?.wage ?? 0, "wage", { min: -1e6, max: 1e6, int: true }),
      };
      // the day job they had before the game started is backstory, not career progress
      if (state.mode.kind === "creation" || (prev?.backstory && prev.title === p.occupation.title && prev.employer === p.occupation.employer)) p.occupation.backstory = true;
      // a first real hire is progress: renown and the career record
      if (state.mode.kind !== "creation" && (!prev || prev.backstory) && !p.occupation.backstory) {
        addRenown(2, `first job: ${p.occupation.title}`);
        if (sim.career && !sim.career.history.some((h) => h.startsWith(p.occupation!.title))) sim.career.history.push(`${p.occupation.title} (hired, ${p.occupation.employer})`);
      }
      if (prev && p.occupation.rank > prev.rank) addRenown(3 * p.occupation.rank, `promoted to ${p.occupation.title}`);
      // keep the career position in step with the actual job
      if (sim.career) {
        sim.career.position = { title: p.occupation.title, wage: p.occupation.wage, employer: p.occupation.employer };
        writeCareerDoc(world, sim.career);
      }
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
      const rec = { name: String(v.name), kind: String(v.kind ?? "asset"), income: toNum(v.income ?? 0, "asset income", { min: -1e6, max: 1e6, int: true }), ...(v.notes ? { notes: String(v.notes) } : {}) };
      if (i >= 0) p.assets[i] = rec;
      else p.assets.push(rec);
      logs.push(`asset: ${JSON.stringify(rec)}`);
    },
    /** Move the player. The destination must exist — write it first. Tracks realm + exploration frontier. */
    move(path: string, forced = false) {
      alive("move");
      const key = world.canon(path);
      if (state.sim.moveLock && !forced && key !== p.location)
        throw new Error("move: the player didn't ask to go anywhere this turn. Keep them where they are and end the beat where they can choose. Only if the world physically forces it (carried, arrested, thrown out) call move(path, true) and show that force in the prose.");
      if (forced) state.sim.moveLock = false; // a shown, forced move isn't an unrequested one
      if (key.startsWith("lore/")) throw new Error("move: lore/ files are the design bible, not places. Write a location document (e.g. locations/<area>/<slug>.md).");
      const body = world.read(key);
      if (body === null) throw new Error(`move: ${key} does not exist. write() the location first.`);
      const meta = frontmatter(body);
      if (meta.type && !/location|place|room|shard|area|district|site|realm/i.test(meta.type)) logs.push(`(note: ${key} has type "${meta.type}", not a location)`);
      const rawDepth = String(meta.depth ?? "").trim();
      const realm = normId(meta.realm) || (/^M/i.test(rawDepth) ? "manifold" : "physical");
      if (key !== p.location) {
        state.sim.prevLoc = p.location;
        state.sim.locSince = state.turn + 1; // the turn in progress
        // the world went on without them: coming back after hours, something here has moved on
        const now = state.clock.day * 1440 + state.clock.minute;
        const visits = (state.sim.visits ??= {});
        if (p.location) visits[p.location] = now;
        const last = visits[key];
        if (last !== undefined && now - last >= 180) {
          const gap = now - last;
          const ago = gap >= 2880 ? `${Math.round(gap / 1440)} days` : gap >= 1440 ? "a day" : `${Math.round(gap / 60)} hours`;
          logs.push(`(the player was last here ${ago} ago, ${clockString({ day: Math.floor(last / 1440), minute: last % 1440 })}. The world went on without them: show ONE small change since then that fits the people here, their business and the hour (someone new on shift, a job finished, a notice gone, a mood shifted). Keep everything established still true.)`);
        }
      }
      p.location = key;
      if (!regGet(state, "realms", realm)) {
        register(state, "realms", { id: realm, desc: "discovered in play" }, "auto");
        logs.push(`new realm discovered: ${realm}`);
        addRenown(10, `first to reach a new realm: ${realm}`);
      }
      p.realm = realm;
      // depth: "-3", "M2", "3" -> how far from the surface of this realm (no upper limit, but renown
      // is paid per new level and a single move can't jump more than 3 levels' worth)
      const level = /^-?M?-?\d+$/i.test(rawDepth) ? Math.abs(parseInt(rawDepth.replace(/M/i, ""), 10)) : NaN;
      if (rawDepth && !Number.isFinite(level)) logs.push(`(note: depth "${rawDepth}" isn't a number; use e.g. depth: -3 or depth: M2)`);
      const prevLevel = hasOwn(p.frontier, realm) ? p.frontier[realm] : 0;
      if (Number.isFinite(level) && level > prevLevel) {
        p.frontier[realm] = level;
        // walking down one flight of stairs isn't an expedition: physical depth pays from -2
        const paid = realm === "physical" ? Math.max(0, level - Math.max(1, prevLevel)) : level - prevLevel;
        if (paid > 0) addRenown(4 * Math.min(3, paid), `new frontier: ${realm} level ${level}`);
      }
      world.append("journal.md", `- [${clockString(state.clock)}] arrived at ${key}`);
      return body;
    },
    clue(id: string, text: string) {
      id = String(id ?? "").trim();
      if (!id) throw new Error("clue(id, text): id required");
      text = String(text ?? "").slice(0, 600);
      const isNew = !hasOwn(p.clues, id);
      p.clues[id] = text;
      if (isNew) {
        sim.mysteryPull = (sim.mysteryPull ?? 0) + 1; // finding clues is how the player pulls the yarn
        world.append("clues.md", `- **${id}** (${clockString(state.clock)}): ${text}`);
        addRenown(1, "uncovered a clue");
      }
      logs.push(`clue ${isNew ? "FOUND" : "updated"}: ${id}`);
      return isNew;
    },
    /**
     * Promise something for later: an NPC's decision, a payment, a meeting.
     * The Director reminds you when it's due (and when the player waits, jump to it).
     */
    agenda(text: string, when: number | string) {
      if (!text) throw new Error('agenda(text, when) needs a description, e.g. agenda("Wen\'s trial shift", "Day 2 05:00")');
      const now = state.clock.day * 1440 + state.clock.minute;
      const due = dueAt(when, state.clock);
      sim.agenda = sim.agenda ?? [];
      const id = `ag${(sim.agenda.reduce((m, a) => Math.max(m, Number(a.id.replace(/\D/g, "")) || 0), 0) + 1)}`;
      sim.agenda.push({ id, text: String(text).slice(0, 300), due });
      logs.push(`agenda ${id} at ${clockString({ day: Math.floor(due / 1440), minute: due % 1440 })} (in ${due - now}m; now ${clockString(state.clock)}): ${text}`);
      return id;
    },
    /** An agenda item happened (or was cancelled). */
    done(id: string) {
      const before = (sim.agenda ?? []).length;
      sim.agenda = (sim.agenda ?? []).filter((a) => a.id !== String(id));
      if (sim.agenda.length === before) throw new Error(`no agenda item ${id}; open: ${(sim.agenda ?? []).map((a) => a.id).join(", ") || "none"}`);
      return true;
    },
    /** The career's first rung was completed: it counts as a career step and new directions get planned. */
    firstRungDone(how = "") {
      const c = sim.career;
      if (!c?.firstRung) throw new Error("no first rung is open");
      c.history.push(`First step: ${c.firstRung.task}${how ? ` (${String(how).slice(0, 120)})` : ""}`);
      c.firstRung = null;
      addRenown(3, "first career step");
      sim.replan = `completed the first step: ${c.history.at(-1)}`;
      writeCareerDoc(world, c);
      logs.push("CAREER: first rung done (new directions will be planned)");
    },
    /** The player struck out in a direction nobody listed: record it as a career branch. */
    branch(b: { direction: string; title: string; milestone: string; wage?: number; fits?: string }) {
      if (!b || typeof b !== "object" || !String(b.direction ?? "").trim() || !String(b.title ?? "").trim()) throw new Error("branch needs {direction, title, milestone}");
      const wage = b.wage === undefined ? undefined : toNum(b.wage, "wage", { min: 0, max: 1e6, int: true });
      if (!sim.career) {
        sim.career = { title: String(p.flags.ambition ?? b.title), position: { title: p.occupation?.title ?? "nobody yet", wage: p.occupation?.wage ?? 0, employer: p.occupation?.employer ?? "self" }, history: [], branches: [], firstRung: null };
      }
      if (sim.career.branches.length >= 8) throw new Error("career already has 8 open directions; grow() one or let the next re-plan prune them");
      sim.career.seq = (sim.career.seq ?? 0) + 1;
      const id = `b${sim.career.seq}-x${sim.career.branches.length + 1}`;
      sim.career.branches.push({ id, direction: String(b.direction), title: String(b.title), milestone: String(b.milestone ?? ""), wage: wage ?? 0, ...(b.fits ? { fits: String(b.fits) } : {}) });
      logs.push(`career branch added: ${id} ${b.direction}`);
      writeCareerDoc(world, sim.career);
      return id;
    },
    /** A career milestone was achieved (branch id or description): moves position, re-plans in the background. */
    grow(branchIdOrText: string) {
      if (!sim.career) throw new Error("no career yet; it is planned once the player's ambition is known (or use branch())");
      const b = achieve(state, String(branchIdOrText ?? ""), world);
      if (!b && /^\[?b\d+-x?\d+\]?$/i.test(String(branchIdOrText).trim())) throw new Error(`no open direction with id ${branchIdOrText}; open: ${sim.career.branches.map((x) => x.id).join(", ") || "none"}`);
      const what = b ? `${b.title}: ${b.milestone}` : String(branchIdOrText).slice(0, 200);
      if (!b) sim.career.history.push(what);
      if (b) api.job({ title: b.title, ...(b.wage ? { wage: b.wage } : {}), rank: Math.min(5, (p.occupation?.rank ?? 0) + 1) });
      addRenown(4, `career step: ${b?.title ?? what}`);
      sim.replan = what;
      logs.push(`CAREER STEP: ${what} (new directions will be planned)`);
      return what;
    },
    /** A morally defining choice: record it and shift the compass (each axis -2..2 per moment). */
    arc(what: string, shifts: Partial<Record<CompassAxis, number>> = {}) {
      if (!what || typeof what !== "string") throw new Error("arc(what, {mercy, honesty, loyalty, means}) needs a description of the choice");
      if (shifts === null || typeof shifts !== "object" || Array.isArray(shifts)) throw new Error("arc shifts must be an object like {mercy: -1, means: -2}");
      // validate everything first, then apply
      const deltas = Object.entries(shifts).map(([k, v]) => {
        if (!COMPASS_AXES.includes(k as CompassAxis)) throw new Error(`unknown compass axis "${k}"; axes: ${COMPASS_AXES.join(", ")}`);
        return [k as CompassAxis, Math.max(-2, Math.min(2, toNum(v, `arc shift ${k}`, { int: true })))] as const;
      });
      for (const [k, d] of deltas) p.arc.compass[k] = Math.max(-5, Math.min(5, p.arc.compass[k] + d));
      what = what.slice(0, 300);
      p.arc.moments = [...p.arc.moments, `[${clockString(state.clock)}] ${what}`].slice(-20);
      sim.lastMomentTurn = state.turn;
      logs.push(`arc: ${what} -> ${compassLabel(p.arc)} ${JSON.stringify(p.arc.compass)}`);
      return compassLabel(p.arc);
    },
    /**
     * Extend the world's open sets: factions, stats, threadKinds, realms,
     * sceneTypes, tiers. Every seeded list is a starting point, never the whole set.
     */
    register(kind: RegKind, e: string | { id: string; name?: string; desc?: string; meta?: Record<string, unknown> }) {
      if (!REG_KINDS.includes(kind)) throw new Error(`register: kind must be one of ${REG_KINDS.join(", ")}`);
      const r = register(state, kind, e, "dm");
      if (kind === "stats" && !hasOwn(p.stats, r.id)) p.stats[r.id] = 0;
      if (kind === "factions" && !hasOwn(p.reputation, r.id)) p.reputation[r.id] = 0;
      logs.push(`registered ${kind}: ${r.id}`);
      return r;
    },
    registry: (kind: RegKind) => {
      if (!REG_KINDS.includes(kind)) throw new Error(`registry(kind): kind must be one of ${REG_KINDS.join(", ")}`);
      return Object.values(sim.registry[kind]).map((e) => ({ id: e.id, name: e.name, desc: e.desc, origin: e.origin }));
    },
    note: (text: string) => world.append("journal.md", `- [${clockString(state.clock)}] ${text}`),
    /** Record an established fact the story must keep (a name, who is where, what is lost or broken, a promise). */
    fact: (text: string) => {
      if (!addCanon(state, tagCanonPerson(state, String(text ?? "")))) throw new Error("fact(text): give a short sentence");
      return `canon: ${String(text).slice(0, 120)}`;
    },
    /** Retire a canon fact that stopped being true (the familiar was found, the debt was paid). */
    /** Track a changing fact about someone/something: attr('npcs/odette-pell.md', 'holding', 'the clinic tablet'); null clears it. */
    attr(entity: string, key: string, value: unknown) {
      const r = setAttribute(world, state, String(entity ?? ""), String(key ?? ""), value, "dm");
      return r.note ? `${r.entity}.${r.key}: ${r.note}` : `${r.entity}.${r.key}${r.changed ? " set" : " unchanged"}`;
    },
    /** Current tracked attributes of an entity, and (with history=true) how they changed. */
    attrs(entity: string, history = false) {
      const e = resolveEntity(world, state, String(entity ?? ""));
      if (!e) throw new Error(`attrs: can't tell who or what "${String(entity).slice(0, 60)}" is`);
      return history ? world.attrHistory(e, 20) : Object.fromEntries(world.getAttrs(e).map((a) => [a.key, `${a.value} (T${a.turn})`]));
    },
    unfact: (match: string) => `retired ${retireCanon(state, String(match ?? ""))} fact(s)`,
    learn: (topic: string, text: string) => codex(topic, text),

    // ---- the Director: factions, clocks, threads, events ----------------
    get sim() {
      return storyGuard(sim);
    },
    /** Reveal a deeper layer (0-3) of a faction to the player, with what they learned. */
    reveal(faction: string, layer: number, what: string) {
      // Seed factions document layers L0-L3; truths can run deeper (L4+) when play uncovers them.
      layer = toNum(layer, "layer", { min: 0, max: 99, int: true });
      faction = normId(faction);
      if (!faction) throw new Error("reveal(factionId, layer, what): faction id required");
      if (!regGet(state, "factions", faction)) {
        register(state, "factions", { id: faction, desc: "revealed in play" }, "auto");
        logs.push(`new faction registered: ${faction}`);
      }
      const f = regGet(state, "factions", faction)!;
      if (layer > Number(f.meta?.maxLayer ?? 3)) f.meta = { ...f.meta, maxLayer: layer };
      const prev = hasOwn(sim.reveals, faction) ? sim.reveals[faction] : 0;
      if (layer > prev) {
        if (layer >= 2) sim.mysteryPull = (sim.mysteryPull ?? 0) + 1; // secrets, not public faces, count as digging
        sim.reveals[faction] = layer;
        addRenown(layer * 2, `learned ${faction} L${layer}`);
      }
      codex(`${faction} — layer ${layer}`, String(what ?? "").slice(0, 600));
      return sim.reveals[faction];
    },
    clock(c: Partial<Clock> & { id: string; faction: string; name: string; segments: number; onFill: string }) {
      if (!c || !c.id || !c.faction || !c.name || !c.onFill) throw new Error("clock needs {id, faction, name, segments, onFill}");
      if (!regGet(state, "factions", c.faction)) register(state, "factions", { id: String(c.faction), desc: "acts through its own clock" }, "auto");
      if (sim.clocks.some((x) => x.id === c.id && !x.done)) throw new Error(`clock ${c.id} already running`);
      const rec: Clock = {
        id: String(c.id),
        faction: normId(c.faction),
        name: String(c.name).slice(0, 160),
        onFill: String(c.onFill).slice(0, 400),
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
      if (n > 0 && (c.gate ?? 0) > (sim.mysteryPull ?? 0)) throw new Error(`clock "${id}" targets the player personally and waits until they dig into the mystery (pull ${sim.mysteryPull ?? 0} of ${c.gate}). Leave it.`);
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
      if (!t || typeof t !== "object" || !t.id || !t.title) throw new Error("thread needs {id, title, next}");
      const existing = sim.threads.find((x) => x.id === String(t.id));
      if (existing) throw new Error(`thread ${t.id} already exists (status: ${existing.status}) — ${existing.status === "active" || existing.status === "dormant" ? "use beat()" : "open a new thread with a different id"}`);
      const kind = t.kind ? normId(t.kind) : "personal";
      if (!regGet(state, "threadKinds", kind)) {
        register(state, "threadKinds", { id: kind, desc: "a kind of story that emerged in play", meta: { spotlight: "other", resolveRenown: 8 } }, "auto");
        logs.push(`new thread kind registered: ${kind}`);
      }
      // explicit undefined fields must not override the defaults
      const given = Object.fromEntries(Object.entries(t).filter(([, v]) => v !== undefined && v !== null));
      const rec: Thread = { status: "active", stage: 0, beats: [], involves: [], known: true, lastTurn: state.turn, ...given, kind, id: String(t.id), title: String(t.title), next: String(t.next ?? "") } as Thread;
      sim.threads.push(rec);
      logs.push(`thread opened: ${rec.id} "${rec.title}"`);
      return rec;
    },
    /** Advance a thread: record what happened, set the next beat. */
    beat(id: string, happened: string, next?: string, opts: { known?: boolean } = {}) {
      const t = findThread(id);
      if (t.status === "resolved" || t.status === "failed") throw new Error(`thread ${id} is already ${t.status}; open a new thread to continue the story`);
      t.beats.push(`[${clockString(state.clock)}] ${String(happened ?? "").slice(0, 400)}`);
      const spot = regGet(state, "threadKinds", t.kind)?.meta?.spotlight === "path" ? ("path" as const) : ("other" as const);
      if (t.kind === "spine") sim.mysteryPull = (sim.mysteryPull ?? 0) + 1; // advancing the mystery itself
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
      const st = String(status ?? "resolved").toLowerCase() === "failed" ? "failed" : "resolved";
      const reward = Number(regGet(state, "threadKinds", t.kind)?.meta?.resolveRenown);
      t.beats.push(`[${clockString(state.clock)}] ${st.toUpperCase()}: ${String(outcome ?? "").slice(0, 400)}`);
      t.status = st;
      addRenown(Number.isFinite(reward) ? Math.max(0, Math.min(100, Math.round(reward))) : 8, `${st} thread "${t.title}"`);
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
    /** A read-only copy: change the mode with send(), never by editing it. */
    get mode() {
      return deepFreeze(structuredClone(state.mode));
    },
    send(evIn: GameEvent | string, extra?: Record<string, unknown>) {
      // send('START_COMBAT', {...}) and send('START_COMBAT') read as send({type:'START_COMBAT', ...})
      const ev = (typeof evIn === "string" ? { type: evIn.trim().toUpperCase(), ...(extra ?? {}) } : evIn) as GameEvent;
      if (!ev || typeof ev !== "object" || typeof ev.type !== "string") throw new Error("send() needs an event object like {type:'TALK', npc:'npcs/x.md'}");
      if (ev?.type === "RESTORE") throw new Error("use restore() to bring the player back (it applies debt and memory loss)");
      const before = state.mode.kind;
      let e: GameEvent = ev;
      if (e.type === "START_SCENE") e = { ...e, sceneType: normId(e.sceneType) };
      if (e.type === "TALK" || e.type === "PARLEY") {
        const npc = world.canon(String(e.npc ?? ""));
        if (!e.npc || typeof e.npc !== "string" || !world.exists(npc)) throw new Error(`${e.type} needs npc: the path of an existing NPC document (got ${JSON.stringify(e.npc)}); write npcs/<slug>.md first`);
        const status = /^status:\s*(.*)$/m.exec(/^---\n([\s\S]*?)\n---/.exec(world.read(npc) ?? "")?.[1] ?? "")?.[1] ?? "";
        if (/^(dead|deceased|destroyed)\b/i.test(status.trim())) throw new Error(`${npc} is dead (status: ${status.trim()}). The dead don't talk; route the story around them (their effects, their people, their records).`);
        e = { ...e, npc };
      }
      state.mode = transition(state.mode, e);
      if (e.type === "START_SCENE" && e.sceneType && !regGet(state, "sceneTypes", e.sceneType)) {
        register(state, "sceneTypes", { id: e.sceneType, desc: "a kind of scene that emerged in play" }, "auto");
        logs.push(`new scene type registered: ${e.sceneType} (describe how it runs with register('sceneTypes', {id, desc}))`);
      }
      if (state.mode.kind === "scene") state.mode.guidance = regGet(state, "sceneTypes", state.mode.type)?.desc;
      logs.push(`mode ${before} -> ${state.mode.kind}`);
      if (e.type === "START_COMBAT") api.tension(2);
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
      time(60 * 12, true);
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
    console: Object.fromEntries(["log", "info", "warn", "error", "debug"].map((k) => [k, (...a: unknown[]) => logs.push(a.map(fmt).join(" "))])),
  };
  return api;
}

// A floating promise in DM code (an un-awaited async helper that throws) must
// never crash the game. Rejections that come from DM code (frames in dm.js)
// are recorded for the run in progress; anything else stays fatal.
let currentRejections: string[] | null = null;
let rejectionHookInstalled = false;
function installRejectionHook() {
  if (rejectionHookInstalled) return;
  rejectionHookInstalled = true;
  process.on("unhandledRejection", (reason) => {
    const stack = reason instanceof Error || (reason && typeof reason === "object" && "stack" in reason) ? String((reason as Error).stack) : "";
    if (stack.includes("dm.js") || stack.includes("dm-probe.js")) {
      const msg = reason instanceof Error ? `${reason.name}: ${reason.message}` : String(reason);
      if (currentRejections) currentRejections.push(msg);
      else console.error(`[sandbox] late error from DM code ignored: ${msg}`);
      return;
    }
    setImmediate(() => {
      throw reason;
    });
  });
}

/** Does this code need an async wrapper? (Real parse, not a regex: "await" inside a string doesn't count.) */
function needsAsync(code: string): boolean {
  try {
    new vm.Script(`"use strict"; (function () {\n${code}\n})`, { filename: "dm-probe.js" });
    return false;
  } catch {
    try {
      new vm.Script(`"use strict"; (async function () {\n${code}\n})`, { filename: "dm-probe.js" });
      return true;
    } catch {
      return false; // a real syntax error: let the sync path report it
    }
  }
}

/**
 * Run one DM code snippet. Transactional: if the code throws, the game state
 * AND every world document it wrote are rolled back, so a "fix and retry"
 * never applies anything twice.
 */
/**
 * When an agenda item falls due, from what the DM can state without arithmetic:
 * minutes from now (90 or "+90" or "2h"), a clock time ("17:00" = the next time
 * the clock reads it), "tomorrow 05:00" (that time on the next day), or an absolute
 * "Day 3 05:00". The booked time is echoed back so a wrong reading is visible.
 */
export function dueAt(when: number | string, clock: { day: number; minute: number }): number {
  const now = clock.day * 1440 + clock.minute;
  if (typeof when === "number") {
    if (!Number.isFinite(when) || when < 0 || when > 365 * 1440) throw new Error("agenda: minutes must be 0..525600");
    return now + Math.round(when);
  }
  const t = String(when ?? "").trim().toLowerCase();
  let m: RegExpExecArray | null;
  if ((m = /^\+?\s*(\d+(?:\.\d+)?)\s*(m|min|mins|minutes|h|hr|hrs|hours|d|days?)?$/.exec(t))) {
    const n = Number(m[1]);
    const unit = m[2]?.[0] ?? "m";
    return now + Math.round(n * (unit === "h" ? 60 : unit === "d" ? 1440 : 1));
  }
  const hm = /(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*$/.exec(t);
  if (hm) {
    let h = Number(hm[1]) % 24;
    const mm = Number(hm[2] ?? 0);
    if (hm[3] === "pm" && h < 12) h += 12;
    if (hm[3] === "am" && h === 12) h = 0;
    const mod = h * 60 + mm;
    const day = /\bday\s*(\d+)/.exec(t);
    if (day) return Number(day[1]) * 1440 + mod;
    if (/tomorrow/.test(t)) return (clock.day + 1) * 1440 + mod;
    // "Thursday 09:00": the next Thursday at 09:00 (today if that time hasn't passed)
    const wd = WEEKDAYS.findIndex((w) => new RegExp(`\\b(${w.toLowerCase()}|${w.slice(0, 3).toLowerCase()})\\b`).test(t));
    if (wd >= 0) {
      let d = clock.day + ((wd - WEEKDAYS.indexOf(weekday(clock.day) as (typeof WEEKDAYS)[number]) + 7) % 7);
      if (d * 1440 + mod <= now) d += 7;
      return d * 1440 + mod;
    }
    let due = clock.day * 1440 + mod;
    if (due <= now) due += 1440;
    return due;
  }
  throw new Error(`agenda: can't read "${String(when).slice(0, 40)}" as a time. Use a clock time ("17:00", "5am", "tomorrow 05:00", "Thursday 09:00", "Day 3 05:00") or minutes from now (90, "2h").`);
}

export async function runCode(code: string, world: World, state: GameState, timeoutMs = 3000): Promise<RunResult> {
  installRejectionHook();
  const bad = FORBIDDEN_CODE.exec(String(code ?? ""));
  if (bad) return { ok: false, output: `ERROR refused: "${bad[0]}" isn't available to game code (reflection, process and module access are off). Use the game API.\nNothing was run.` };
  const logs: string[] = [];
  const rejections: string[] = [];
  const snapshot = structuredClone(state);
  // microtaskMode "afterEvaluate": promise callbacks run inside the context and
  // inside the timeout, and are drained before runInContext returns, so nothing
  // can mutate state after sanitize() or hang the host.
  const ctx = vm.createContext(Object.create(null), { microtaskMode: "afterEvaluate", codeGeneration: { strings: false, wasm: false } });
  const api = makeApi(world, state, logs);
  for (const key of Object.keys(api)) {
    const d = Object.getOwnPropertyDescriptor(api, key)!;
    // API globals are read-only: in strict mode, reassigning one throws instead of silently doing nothing.
    Object.defineProperty(ctx, key, "value" in d ? { value: d.value, writable: false, enumerable: true } : { get: d.get, enumerable: true });
  }
  const isAsync = needsAsync(code);
  const src = isAsync
    ? `"use strict"; (async () => {\n${code}\n})().then((v) => { globalThis.__done = { ok: true, v }; }, (e) => { globalThis.__done = { ok: false, e }; });`
    : `"use strict"; try { globalThis.__done = { ok: true, v: (function () {\n${code}\n})() }; } catch (e) { globalThis.__done = { ok: false, e }; }`;
  currentRejections = rejections;
  try {
    const value = world.atomic(() => {
      const script = new vm.Script(src, { filename: "dm.js" });
      sealed(() => script.runInContext(ctx, { timeout: timeoutMs }));
      const done = (ctx as { __done?: { ok: boolean; v?: unknown; e?: unknown } }).__done;
      if (!done) throw new Error("code awaited something that never resolved (the game API is synchronous; no timers or network)");
      if (!done.ok) throw done.e;
      return done.v;
    });
    // let process-level unhandledRejection events for this run fire while we're still collecting them
    await new Promise((r) => setImmediate(r));
    sanitize(state);
    const parts = [];
    if (logs.length) parts.push(`logs:\n${logs.join("\n")}`);
    if (rejections.length) parts.push(`warnings (un-awaited async code failed; its effects may be partial):\n${rejections.join("\n")}`);
    if (value !== undefined) parts.push(`return:\n${truncate(safeJson(value))}`);
    const pl = state.player;
    parts.push(`state: mode=${state.mode.kind} hp=${pl.hp}/${pl.maxHp} cycles=${pl.credits} loc=${pl.location} time=${clockString(state.clock)} renown=${pl.renown}`);
    return { ok: true, output: parts.join("\n\n") };
  } catch (err) {
    // Roll the game state back to before the run (world writes were rolled back by atomic()).
    for (const k of Object.keys(state) as Array<keyof GameState>) delete (state as Partial<GameState>)[k];
    Object.assign(state, snapshot);
    sanitize(state);
    const msg = err && typeof err === "object" && "message" in err ? `${(err as Error).name ?? "Error"}: ${(err as Error).message}` : String(err);
    return { ok: false, output: `ERROR ${msg}\nNothing from this run was applied (state and documents rolled back); fix the code and run it again.${logs.length ? `\n\nlogs before error:\n${logs.join("\n")}` : ""}` };
  } finally {
    currentRejections = null;
  }
}

function deepFreeze<T>(o: T): T {
  if (o && typeof o === "object") {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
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
