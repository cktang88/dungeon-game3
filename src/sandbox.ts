/**
 * Code mode: instead of dozens of narrow tools, the DM gets one tool,
 * run_code, and writes JavaScript against a small game API. One call can
 * grep the world, roll dice, move the player, write a new room and update an
 * NPC's memory — the way a human DM juggles notes, dice and the map at once.
 *
 * node:vm is NOT a security boundary. It is here to give the model a clean
 * global scope and a CPU timeout; the code comes from the DM model of a local
 * single-player game, and every file write goes through World, which confines
 * paths to the save directory.
 */
import vm from "node:vm";
import { transition, type GameEvent } from "./machine.js";
import { STATS, clockString, type GameState, type Stat } from "./state.js";
import type { World } from "./world.js";

export interface RunResult {
  ok: boolean;
  output: string; // what the DM sees as the tool result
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

/** Build the API object exposed to DM code for one turn. */
export function makeApi(world: World, state: GameState, logs: string[]) {
  const p = state.player;
  const fmt = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v, null, 1));

  const findItem = (name: string) =>
    p.inventory.find((i) => i.name.toLowerCase() === String(name).toLowerCase());

  const api = {
    // ---- world files -------------------------------------------------
    read: (path: string) => world.read(path),
    section: (path: string, heading: string) => world.section(path, heading),
    exists: (path: string) => world.exists(path),
    ls: (dir = "") => world.ls(dir),
    grep: (pattern: string, opts?: { dir?: string; ignoreCase?: boolean; max?: number }) => world.grep(pattern, opts),
    write: (path: string, markdown: string) => world.write(path, markdown),
    append: (path: string, text: string) => world.append(path, text),
    patch: (path: string, find: string, replace: string) => world.patch(path, find, replace),

    // ---- player ------------------------------------------------------
    player: p,
    get mode() {
      return state.mode;
    },
    get time() {
      return clockString(state.clock);
    },
    advance(minutes: number) {
      const total = state.clock.minute + Math.max(0, Math.round(minutes));
      state.clock.day += Math.floor(total / 1440);
      state.clock.minute = total % 1440;
      return clockString(state.clock);
    },
    roll,
    /** d20 + stat (+mod) vs dc. Natural 20 always succeeds, natural 1 always fails. */
    check(stat: Stat, dc: number, mod = 0) {
      if (!STATS.includes(stat)) throw new Error(`unknown stat "${stat}"; stats: ${STATS.join(", ")}`);
      const d = roll("d20").total;
      const total = d + (p.stats[stat] ?? 0) + mod;
      const success = d === 20 || (d !== 1 && total >= dc);
      const res = { stat, dc, die: d, total, success, margin: total - dc, crit: d === 20, fumble: d === 1 };
      logs.push(`check ${stat} dc${dc}: d20=${d} total=${total} -> ${success ? "SUCCESS" : "FAIL"}`);
      return res;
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
      return true;
    },
    rep(faction: string, delta: number) {
      const v = (p.reputation[faction] ?? 0) + delta;
      p.reputation[faction] = Math.max(-3, Math.min(3, v));
      logs.push(`rep ${faction} -> ${p.reputation[faction]}`);
    },
    /** Move the player. The destination file must exist — write it first. */
    move(path: string) {
      if (!world.exists(path)) throw new Error(`move: ${path} does not exist. write() the location first.`);
      p.location = path;
      world.append("journal.md", `- [${clockString(state.clock)}] arrived at ${path}`);
      return world.read(path);
    },
    clue(id: string, text: string) {
      const isNew = !(id in p.clues);
      p.clues[id] = text;
      if (isNew) world.append("clues.md", `- **${id}** (${clockString(state.clock)}): ${text}`);
      logs.push(`clue ${isNew ? "FOUND" : "updated"}: ${id}`);
      return isNew;
    },
    note: (text: string) => world.append("journal.md", `- [${clockString(state.clock)}] ${text}`),

    // ---- state machine -----------------------------------------------
    send(ev: GameEvent) {
      const before = state.mode.kind;
      state.mode = transition(state.mode, ev);
      logs.push(`mode ${before} -> ${state.mode.kind}`);
      return state.mode;
    },
    /** Respawn from backup after death: debt, lost memories, a new condition. */
    restore() {
      state.mode = transition(state.mode, { type: "RESTORE" });
      p.restores += 1;
      p.hp = p.maxHp;
      p.debt += 1500 * p.restores;
      p.location = "locations/saltgrave/ninefold-clinic.md";
      const lost = Object.keys(p.clues);
      const forgotten = lost.length ? lost[Math.floor(Math.random() * lost.length)] : null;
      if (forgotten) delete p.clues[forgotten];
      p.conditions.push(`restored from backup x${p.restores}`);
      api.advance(60 * 12);
      return { debt: p.debt, forgottenClue: forgotten };
    },

    // ---- helpers -----------------------------------------------------
    pick: <T,>(xs: T[]): T => xs[Math.floor(Math.random() * xs.length)],
    slug: (s: string) =>
      String(s)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, ""),
    console: {
      log: (...a: unknown[]) => logs.push(a.map(fmt).join(" ")),
    },
  };
  return api;
}

/** Run one DM code snippet. Async allowed (top-level await works). */
export async function runCode(code: string, world: World, state: GameState, timeoutMs = 2000): Promise<RunResult> {
  const logs: string[] = [];
  const api = makeApi(world, state, logs);
  const ctx = vm.createContext({ ...api, player: state.player });
  // getters don't survive the spread; define them on the context directly
  Object.defineProperty(ctx, "mode", { get: () => state.mode });
  Object.defineProperty(ctx, "time", { get: () => clockString(state.clock) });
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
    parts.push(`state: mode=${state.mode.kind} hp=${state.player.hp}/${state.player.maxHp} credits=${state.player.credits} loc=${state.player.location} time=${clockString(state.clock)}`);
    return { ok: true, output: parts.join("\n\n") };
  } catch (err) {
    sanitize(state);
    const msg = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    return { ok: false, output: `ERROR ${msg}${logs.length ? `\n\nlogs before error:\n${logs.join("\n")}` : ""}` };
  }
}

/** The DM can mutate `player` freely; keep the shape sane afterwards. */
function sanitize(state: GameState) {
  const p = state.player;
  const num = (v: unknown, d: number) => (Number.isFinite(Number(v)) ? Number(v) : d);
  p.maxHp = Math.max(1, num(p.maxHp, 10));
  p.hp = Math.min(p.maxHp, Math.max(0, num(p.hp, p.maxHp)));
  p.credits = Math.max(0, Math.round(num(p.credits, 0)));
  p.debt = Math.max(0, Math.round(num(p.debt, 0)));
  for (const s of STATS) p.stats[s] = Math.max(-2, Math.min(5, Math.round(num(p.stats?.[s], 0))));
  if (!Array.isArray(p.inventory)) p.inventory = [];
  p.inventory = p.inventory
    .filter((i) => i && typeof i.name === "string")
    .map((i) => ({ ...i, qty: Math.round(num(i.qty, 1)) }))
    .filter((i) => i.qty > 0);
  for (const k of ["cyberware", "conditions"] as const) if (!Array.isArray(p[k])) p[k] = [];
  if (p.hp <= 0 && state.mode.kind !== "dead") state.mode = { kind: "dead", cause: "wounds" };
}

function truncate(s: string, n = 6000) {
  return s.length > n ? s.slice(0, n) + `\n...[truncated ${s.length - n} chars]` : s;
}
