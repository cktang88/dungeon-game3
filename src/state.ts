import type { Mode } from "./machine.js";
import { record, type Op } from "./story.js";
import type { Hook } from "./hooks.js";

export const STATS = ["body", "reflex", "tech", "wits", "nerve", "charm"] as const;
export type Stat = (typeof STATS)[number];

export interface Item {
  name: string;
  qty: number;
  notes?: string;
}

/** A life path in progress (see lore/lifepaths.md). */
export interface Occupation {
  path: string; // cook, cop, gangster, scientist, ... or invented
  title: string; // "line cook", "Deputy Marshal"
  employer: string; // faction id or entity path
  rank: number; // 0-5
  wage: number; // cycles per day
  /** set at character creation: the day job they had before; not yet their career */
  backstory?: boolean;
}

/**
 * The shape of the player's stated ambition, from their own words: a dark
 * start (crime, force), a turn (start one way, become another), a Manifold
 * builder, or straight. Used to keep the planner, DM and ledger honest about it.
 */
export function arcShape(text: string): { dark: boolean; turn: boolean; manifold: boolean } {
  const t = String(text ?? "").toLowerCase();
  return {
    dark: /\b(thief|steal|heist|crime|criminal|crook|gang|enforcer|mob|syndicate|smuggl|con artist|con man|assassin|hitman|fence|racket|loan shark|kingpin|boss of)/.test(t),
    turn: /\b(turn (against|good|on)|then (slowly )?turn|redeem|redemption|go straight|get out|later become|change sides|fall from)/.test(t),
    manifold: /\b(manifold|shard|virtual|worldbuild|world-build|build(s|ing)? (a |my own )?worlds?)/.test(t),
  };
}

/** Anything that earns (or costs) per day: a kitchen, a crew, a shard, delegations. */
export interface Asset {
  name: string;
  kind: string; // business, property, shard, crew, delegations, contract, investment...
  income: number; // cycles per day (negative = upkeep)
  notes?: string;
}

export interface Player {
  name: string;
  pronouns: string; // as the player gave them; "they/them" until stated
  background: string;
  hp: number;
  maxHp: number;
  credits: number; // "cycles" in fiction
  debt: number;
  stats: Record<string, number>; // seeded with STATS; any registered stat can be added
  location: string;
  realm: string; // seeded: physical, manifold; any registered realm
  covenant: string; // faction id of primary Covenant
  occupation: Occupation | null;
  assets: Asset[];
  inventory: Item[];
  augments: string[]; // body mods, familiar, interfaces
  conditions: string[];
  reputation: Record<string, number>; // faction id -> -3..3
  heat: Record<string, number>; // jurisdiction/faction -> 0..5 law/enemy attention
  renown: number; // overall standing; tiers in RENOWN_TIERS
  frontier: Record<string, number>; // realm -> deepest level reached (0 = surface), grows without limit
  clues: Record<string, string>;
  arc: Arc;
  flags: Record<string, unknown>;
  restores: number;
}

/** A faction's progress track. When filled, its event happens in the world. */
export interface Clock {
  id: string;
  faction: string;
  name: string;
  segments: number;
  filled: number;
  perDay: number; // expected ticks per in-game day (Director rolls)
  visibility: string; // hidden | rumored | known (unknown values are treated as hidden)
  onFill: string; // what happens when it fills
  /** Minimum mysteryPull before this clock may advance (plots that come for the player personally wait until they've dug). */
  gate?: number;
  done?: boolean;
}

/** An ongoing story line: the spine (mystery), faction conflicts, the player's own arcs. */
export interface Thread {
  id: string;
  title: string;
  kind: string; // seeded kinds: spine, faction, personal, path; any registered kind
  status: "active" | "dormant" | "resolved" | "failed";
  stage: number;
  next: string; // the next beat that could happen
  beats: string[]; // what has happened so far
  involves: string[]; // faction ids / entity paths
  known: boolean; // does the player know this thread exists?
  lastTurn: number;
}

export interface WorldEvent {
  archived?: boolean; // written to the permanent world history (history.md)
  id: string;
  when: string;
  source: string; // clock id, faction, or "dm"
  text: string;
  surfaced: boolean; // has the player encountered it (news, rumor, scene)?
}

/** One direction the player's career could grow next. */
export interface Branch {
  id: string;
  direction: string; // short label: "open a stall", "go into smuggling", "the Mind-taster circuit"
  title: string; // the position it leads to
  wage: number; // cycles/day at that position (rough)
  milestone: string; // the concrete, playable achievement that gets them there
  fits?: string; // which playstyle or past choice it grows from
}

/**
 * A career is not a ladder. It's where the player stands now plus a handful
 * of open directions, re-planned from wherever they actually end up and how
 * they actually play. Titles, wages and directions are generated, not drawn
 * from a fixed table; the player can also strike out in a direction nobody
 * listed, which becomes a new branch.
 */
export interface Career {
  title: string; // the arc in a few words ("from line cook to ...")
  position: { title: string; wage: number; employer: string };
  history: string[]; // milestones achieved, in order
  branches: Branch[];
  firstRung: { who: string; where: string; task: string } | null;
  seq?: number; // monotonic counter for branch ids (never reused)
}

export const COMPASS_AXES = ["mercy", "honesty", "loyalty", "means"] as const;
export type CompassAxis = (typeof COMPASS_AXES)[number];

/**
 * Character arc: no good/evil meter. Four axes from -5 to +5, moved by
 * defining choices. mercy: ruthless↔kind; honesty: deceptive↔truthful;
 * loyalty: self-first↔others-first; means: any means↔by the rules.
 */
export interface Arc {
  compass: Record<CompassAxis, number>;
  moments: string[]; // defining choices, most recent last
}

export function compassLabel(a: Arc): string {
  const c = a.compass;
  const pick = (v: number, neg: string, pos: string) => (v <= -2 ? neg : v >= 2 ? pos : "");
  const words = [
    pick(c.mercy, "ruthless", "kind"),
    pick(c.honesty, "deceptive", "honest"),
    pick(c.means, "by-any-means", "principled"),
  ].filter(Boolean);
  const noun = c.loyalty <= -2 ? "lone wolf" : c.loyalty >= 2 ? "loyalist" : "drifter";
  if (!words.length && Math.max(...Object.values(c).map(Math.abs)) <= 1) return "unwritten";
  const gray = (c.mercy >= 2 && c.means <= -2) || (c.mercy <= -2 && c.means >= 2);
  return `${words.join(", ")} ${noun}${gray ? " (gray)" : ""}`.trim();
}

export interface Sim {
  clocks: Clock[];
  threads: Thread[];
  events: WorldEvent[];
  tension: number; // 0-10 pacing meter
  quiet: number; // turns since something pushed back
  reveals: Record<string, number>; // faction id -> deepest layer revealed (0-3)
  nextId: number;
  sceneTurns: number; // consecutive turns at the same location
  sceneLoc: string;
  offscreen: string[]; // recent off-screen clock movements, for foreshadowing
  career?: Career | null;
  registry: Registry;
  replan?: string | null; // set when a career milestone was achieved; the planner re-plans in the background
  planRetryTurn?: number; // after a failed plan, don't retry before this turn
  agenda?: Array<{ id: string; text: string; due: number }>; // promised follow-ups (due = absolute game minute)
  offPath?: number; // consecutive turns with no progress on the player's own path
  /**
   * How hard the player has pulled on the mystery's yarn (clues found, secrets
   * uncovered, mystery threads advanced). The mystery is opt-in: it stays in
   * the background until the player chooses to dig, and only then deepens.
   */
  mysteryPull?: number;
  /** Last turn the ledger saw a scene about the player's own career (keeps the off-path alarm quiet while they work). */
  careerTurn?: number;
  /** Consecutive failed checks; after two, the next attempt at the same goal gets a way through. */
  failStreak?: number;
  /** Turn of the last recorded defining moment (one per few turns, so the compass isn't spammed). */
  lastMomentTurn?: number;
  /** career turns in a row where a gatekeeper added a condition instead of paying out */
  gateStall?: number;
  spotlight?: Array<"path" | "other">; // which kind of thread each recent beat advanced
  /**
   * Long memory the DM sees every turn, beyond the last few exchanges: one or
   * more short lines per turn (what the player actually said and did, where,
   * and who told them what). Memory probes are answered from this, never invented.
   */
  chronicle?: Array<{ t: number; text: string }>;
  /** Established facts that must not be contradicted (the ledger adds and retires them). */
  canon?: Array<{ t: number; fact: string }>;
  /** A continuity error the ledger caught in the last narration; shown once, then cleared. */
  correction?: string | null;
  /** Where the player was before this location, and since which turn they've been here. */
  prevLoc?: string;
  locSince?: number;
  /** when the player last left each place (absolute game minute) */
  visits?: Record<string, number>;
  /** In-game minutes skipped so far this turn (reset each turn). */
  turnSpent?: number;
  /** Most minutes this turn's action may cover (from what the player asked for); unset = TURN_TIME_BUDGET. */
  turnCap?: number;
  /** Every documented NPC and what the player knows of them (src/people.ts). */
  people?: Record<string, import("./people.js").Person>;
  /** notable things people saw, spreading to those connected to them (src/people.ts spreadRumors) */
  rumors?: Array<{ text: string; from: string; at: number; reached: string[] }>;
  /** every timed event the story established, in order (src/timeline.ts) */
  timeline?: import("./timeline.js").TimelineEntry[];
  /** each tracked person's plan for the next day or so (src/schedule.ts) */
  schedules?: Record<string, import("./schedule.js").Schedule>;
  /** the last few accepted beats (src/beat.ts): what changed for the player, to catch stalls */
  beats?: Array<{ t: number; changes: string; outcome: string; progress?: string }>;
  /** off-screen happenings for the narrator's next turn (shown once) */
  worldNotes?: string[];
  /** changes to the story record since the last logged turn (src/story.ts); logged with the next turn */
  ops?: Op[];
  /** open questions and promises the story has raised (src/hooks.ts) */
  hooks?: Hook[];
  /** exactly where the player is within their location, from the last accepted decision (src/beat.ts) */
  spot?: { loc: string; at: string; t: number };
  /** True while a turn runs whose player didn't ask to move: move() refuses unless forced. */
  moveLock?: boolean;
  /** The last midnight economy tick, shown to the DM once (director brief). */
  moneyNotice?: string;
  /** This turn's dice stream (seed + position); see diceStream(). */
  dice?: { seed: number; n: number };
}

export const CHRONICLE_MAX = 160;
export const CANON_MAX = 150;

export interface GameTime {
  day: number;
  minute: number;
}

export interface GameState {
  version: 2;
  player: Player;
  mode: Mode;
  clock: GameTime;
  turn: number;
  sim: Sim;
  recent: Array<{ player: string; dm: string }>;
  /** Long-context mode: the whole played conversation, verbatim, oldest first (bounded; older turns live on in the chronicle). */
  history?: Array<{ t: number; player: string; dm: string }>;
}

// ---------------------------------------------------------------------------
// Registry: every list the game starts with is a SEED, never the whole set.
// The DM extends any kind with register(); first use of an unknown faction,
// stat, thread kind, realm or scene type auto-registers it.
// ---------------------------------------------------------------------------
export const REG_KINDS = ["factions", "stats", "threadKinds", "realms", "sceneTypes", "tiers"] as const;
export type RegKind = (typeof REG_KINDS)[number];
export interface RegEntry {
  id: string;
  name: string;
  desc?: string;
  origin: "seed" | "dm" | "player";
  meta?: Record<string, unknown>;
}
export type Registry = Record<RegKind, Record<string, RegEntry>>;

const STAT_DESC: Record<Stat, string> = {
  body: "strength, endurance, brute force, swimming",
  reflex: "speed, aim, dodging, sneaking, driving",
  tech: "hacking, crafting, repairing, permissions, medicine",
  wits: "noticing, deducing, remembering, navigating",
  nerve: "courage, resisting fear or pain, keeping calm, intimidation",
  charm: "persuading, lying, charming, reading people",
};

export function seedRegistry(): Registry {
  const seed = (id: string, name: string, desc?: string, meta?: Record<string, unknown>): RegEntry => ({ id, name, origin: "seed", ...(desc ? { desc } : {}), ...(meta ? { meta } : {}) });
  const by = (xs: RegEntry[]) => Object.fromEntries(xs.map((x) => [x.id, x]));
  return {
    factions: by(FACTIONS.map((f) => seed(f, f, "seed faction (lore/factions.md)", { maxLayer: 3 }))),
    stats: by(STATS.map((s) => seed(s, s, STAT_DESC[s]))),
    threadKinds: by([
      seed("spine", "spine", "a main storyline", { spotlight: "other", resolveRenown: 25 }),
      seed("faction", "faction", "a faction's plot", { spotlight: "other", resolveRenown: 8 }),
      seed("personal", "personal", "the player's personal story", { spotlight: "path", resolveRenown: 8 }),
      seed("path", "path", "the player's ambition / career", { spotlight: "path", resolveRenown: 12 }),
    ]),
    realms: by([
      seed("physical", "Saltgrave", "the city and the sealed old city below it; depth counts down", { axis: "depth" }),
      seed("manifold", "the Manifold", "the virtual universe; layers count outward (M0, M1, ...)", { axis: "layer" }),
    ]),
    sceneTypes: by([
      seed("chase", "chase", "pursuit: positions shift each beat; terrain matters; ends caught, lost or cornered"),
      seed("negotiation", "negotiation", "several parties bargain: each has a want, a walk-away point and leverage; track concessions"),
      seed("heist", "heist", "plan → approach → complication → improvise → exit; reward preparation, punish loose ends"),
      seed("trial", "trial", "a hearing before a judge, a Mind, a clan or an assembly: testimony, evidence, a verdict with consequences"),
      seed("ritual", "ritual", "a ceremony with stakes: rules, witnesses, something answers"),
      seed("montage", "montage", "compressed time: several beats of progress and one complication"),
    ]),
    tiers: by(RENOWN_TIERS.map((t, i) => seed(`t${i}`, t.name, t.reach, { min: t.min }))),
  };
}

/** Add (or update) a registry entry. Returns the entry. */
/** Canonical registry id: trimmed, lowercase, spaces → dashes ("Halden-Ito " and "halden-ito" are one faction). */
export function normId(id: unknown): string {
  return String(id ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .slice(0, 80);
}

export const hasOwn = (o: object | null | undefined, k: string) => !!o && Object.prototype.hasOwnProperty.call(o, k);

/** Look up a registry entry by (normalized) id, own keys only. */
export function regGet(state: GameState, kind: RegKind, id: unknown): RegEntry | undefined {
  const k = normId(id);
  const reg = state.sim.registry[kind];
  return hasOwn(reg, k) ? reg[k] : undefined;
}

/**
 * Add (or update) a registry entry. Accepts a bare id string. Auto-registration
 * (origin "auto") never overwrites an existing entry's description.
 */
export function register(
  state: GameState,
  kind: RegKind,
  e: string | { id: string; name?: string; desc?: string; meta?: Record<string, unknown> },
  origin: RegEntry["origin"] | "auto" = "dm",
): RegEntry {
  const entry = typeof e === "string" ? { id: e } : e;
  if (!entry || typeof entry !== "object" || typeof entry.id !== "string" || !normId(entry.id)) {
    throw new Error(`register(${kind}, {id, name, desc, meta}): a non-empty string id is required`);
  }
  if (kind === "tiers" && !hasOwn(state.sim.registry.tiers, normId(entry.id)) && !Number.isFinite(Number(entry.meta?.min))) {
    throw new Error("register('tiers', ...) needs a numeric meta.min (the renown where the tier starts)");
  }
  const reg = state.sim.registry[kind];
  const id = normId(entry.id);
  const prev = hasOwn(reg, id) ? reg[id] : undefined;
  if (prev && origin === "auto") return prev;
  const meta = { ...(prev?.meta ?? {}), ...(entry.meta && typeof entry.meta === "object" ? entry.meta : {}) };
  if (kind === "tiers" && !Number.isFinite(Number(meta.min))) throw new Error("tier meta.min must be a number");
  const desc = entry.desc ?? prev?.desc;
  reg[id] = { id, name: String(entry.name ?? prev?.name ?? entry.id).slice(0, 120), origin: prev?.origin ?? (origin === "auto" ? "dm" : origin), ...(desc ? { desc: String(desc).slice(0, 400) } : {}), meta };
  return reg[id];
}

export const RENOWN_TIERS = [
  { min: 0, name: "Nobody", reach: "your street, your friends" },
  { min: 10, name: "Local", reach: "your district knows your name; small favors, small enemies" },
  { min: 30, name: "Known", reach: "factions notice you; doors in the Spires and the Commons open; rivals appear" },
  { min: 70, name: "Notable", reach: "faction leaders deal with you; a Mind may take an interest; the news covers you" },
  { min: 150, name: "Powerful", reach: "you move Covenant politics; Minds negotiate with you; armies of forks or crews follow" },
  { min: 300, name: "Legendary", reach: "you can change what Saltgrave is; the Accord itself is in play" },
] as const;

/** Renown tier from the registry (seed tiers + any the DM named). Past the last, tiers keep going. */
export function tierOf(renown: number, reg?: Registry) {
  renown = Number.isFinite(renown) ? renown : renown > 0 ? 1e15 : 0;
  const tiers = (reg ? Object.values(reg.tiers) : RENOWN_TIERS.map((t, i) => ({ id: `t${i}`, name: t.name, desc: t.reach, meta: { min: t.min } })))
    .map((t) => ({ name: t.name, reach: t.desc ?? "", min: Number(t.meta?.min) }))
    .filter((t) => Number.isFinite(t.min))
    .sort((a, b) => a.min - b.min);
  let t = 0;
  tiers.forEach((x, i) => {
    if (renown >= x.min) t = i;
  });
  const top = tiers[tiers.length - 1];
  // Beyond the highest named tier, standing keeps compounding: every doubling is a new, unnamed tier.
  if (t === tiers.length - 1 && top.min > 0 && renown >= top.min * 2) {
    const beyond = Math.floor(Math.log2(renown / top.min));
    return { tier: t + beyond, name: beyond <= 3 ? `${top.name} ${"+".repeat(beyond)}` : `${top.name} +${beyond}`, reach: `beyond anything the city has a word for — name this tier with register('tiers', {id, name, desc, meta:{min: ${top.min * 2 ** beyond}}})`, min: top.min * 2 ** beyond };
  }
  return { tier: t, ...tiers[t] };
}

/** Next tier threshold (for progress bars), or null if beyond the named ones. */
export function nextTierMin(renown: number, reg?: Registry): number | null {
  if (!Number.isFinite(renown)) return null;
  const mins = (reg ? Object.values(reg.tiers).map((t) => Number(t.meta?.min)) : RENOWN_TIERS.map((t) => t.min)).filter((m) => Number.isFinite(m)).sort((a, b) => a - b);
  const n = mins.find((m) => m > renown);
  return n ?? (mins.length ? Math.max(...mins) * 2 ** (Math.floor(Math.log2(Math.max(1, renown / Math.max(1, Math.max(...mins))))) + 1) : null);
}

export const FACTIONS = [
  "civic-steward", "halden-ito", "the-exchange", "liquid-ward", "works-guild", "lantern-compact", "the-unforked",
  "deep-parish", "accord-registry", "accord-marshals", "slow-kitchens", "the-lyceum", "house-vey", "quiet-hands",
  "cartographers-lodge",
] as const;

/** What the city is doing at this hour (keeps narration consistent with the clock). */
/** Day 1 (the night the game opens) is a Monday; the weekday is derived, never invented. */
export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export function weekday(day: number): string {
  return WEEKDAYS[(((Math.floor(day) - 1) % 7) + 7) % 7];
}
/** "Day 2 (Tuesday), 17:00": what the DM sees, so it never has to work out the weekday. */
export function clockLong(c: GameTime): string {
  return clockString(c).replace(/^Day (\d+)/, (m, d) => `${m} (${weekday(Number(d))})`);
}

export function dayPhase(c: GameTime): string {
  const h = Math.floor(c.minute / 60);
  if (h < 5) return "deep night: kitchens closed, streets near-empty, night shifts only";
  if (h < 7) return "dawn: first light, early kitchens lighting stoves, grid crews changing shift";
  if (h < 11) return "morning: markets open, offices and the Registry working";
  if (h < 14) return "midday: lunch service, the city at its busiest";
  if (h < 17) return "afternoon: work hours, prep for dinner service";
  if (h < 21) return "evening: dinner rush on Kettle Street, crowds, sleeve-tourists";
  return "late evening: kitchens closing, bars and the Undercroft markets waking up";
}

export function clockString(c: GameTime): string {
  const h = Math.floor(c.minute / 60);
  const m = c.minute % 60;
  return `Day ${c.day}, ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const fin = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : d);
/** Money-like numbers: ±Infinity clamps to a ceiling instead of being "repaired" to 0. */
export const MONEY_CAP = 1e12;
const money = (v: unknown, d: number) => (v === Infinity ? MONEY_CAP : v === -Infinity ? -MONEY_CAP : Math.max(-MONEY_CAP, Math.min(MONEY_CAP, fin(v, d))));
const numMap = (v: unknown, lo: number, hi: number): Record<string, number> =>
  isObj(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, Math.max(lo, Math.min(hi, Math.round(fin(x, 0))))]).filter(([, x]) => x !== 0)) : {};

/**
 * Repair anything the DM's code (or a bad save) left malformed: nulls,
 * strings in numeric fields, NaN, wrong shapes, circular objects. Runs after
 * every code execution and before every save, so one bad line of model code
 * can never brick a campaign.
 */
export function repairState(state: GameState, defaults: { location: string }): void {
  // registry first: everything else validates against it
  if (!isObj(state.sim)) (state as unknown as Record<string, unknown>).sim = {};
  const seedReg = seedRegistry();
  const curReg: Record<string, unknown> = isObj((state.sim as unknown as Record<string, unknown>).registry) ? ((state.sim as unknown as Record<string, unknown>).registry as Record<string, unknown>) : {};
  const reg = {} as Registry;
  for (const k of REG_KINDS) {
    const cur: Record<string, unknown> = isObj(curReg[k]) ? (curReg[k] as Record<string, unknown>) : {};
    const entries = Object.values(cur)
      .filter((e): e is Record<string, unknown> => isObj(e) && Boolean(e.id))
      .map((e) => ({ id: String(e.id), name: String(e.name ?? e.id), origin: (["seed", "dm", "player"] as const).includes(e.origin as "seed") ? (e.origin as RegEntry["origin"]) : "dm", ...(e.desc ? { desc: String(e.desc) } : {}), meta: isObj(e.meta) ? e.meta : {} }));
    const ok = k === "tiers" ? entries.filter((e) => Number.isFinite(Number((e.meta as Record<string, unknown>)?.min)) && (Number((e.meta as Record<string, unknown>).min) > 0 || e.id === "t0")) : entries;
    reg[k] = { ...seedReg[k], ...Object.fromEntries(ok.map((e) => [e.id, e])) };
  }
  (state.sim as unknown as Record<string, unknown>).registry = reg;
  const auto = (kind: RegKind, raw: string, desc: string) => {
    const id = normId(raw);
    if (id && !hasOwn(reg[kind], id)) reg[kind][id] = { id, name: raw.trim() || id, origin: "dm", desc, meta: {} };
    return id;
  };

  if (!isObj(state.player)) (state as { player: unknown }).player = {}; // every field below is filled with a default
  const p = state.player as unknown as Record<string, unknown> & Player;
  // only known fields live on the player; free-form data belongs in player.flags
  for (const k of Object.keys(p)) if (!PLAYER_FIELDS.has(k)) delete p[k];
  p.name = typeof p.name === "string" ? p.name : String(p.name ?? "");
  p.background = typeof p.background === "string" ? p.background : String(p.background ?? "");
  p.pronouns = typeof p.pronouns === "string" && p.pronouns.trim() ? p.pronouns : "they/them";
  p.maxHp = Math.max(1, Math.round(fin(p.maxHp, 10)));
  p.hp = Math.min(p.maxHp, Math.max(0, Math.round(fin(p.hp, p.maxHp))));
  p.credits = Math.max(0, Math.round(money(p.credits, 0)));
  p.debt = Math.max(0, Math.round(money(p.debt, 0)));
  p.renown = Math.max(0, Math.round(money(p.renown, 0)));
  p.restores = Math.max(0, Math.round(fin(p.restores, 0)));
  const rawStats: Record<string, unknown> = isObj(p.stats) ? p.stats : {};
  const stats: Record<string, number> = Object.create(null);
  for (const [k, v] of Object.entries(rawStats)) {
    if (!Number.isFinite(Number(v)) || v === null || v === "") continue;
    const id = auto("stats", k, "added in play"); // "Night Vision" -> night-vision, value kept
    if (id) stats[id] = Number(v);
  }
  p.stats = Object.fromEntries(Object.keys(reg.stats).map((s) => [s, Math.max(-2, Math.min(5, Math.round(fin(stats[s], 0))))]));
  p.location = typeof p.location === "string" && p.location ? p.location : defaults.location;
  p.realm = typeof p.realm === "string" && p.realm.trim() ? p.realm.trim() : "physical";
  auto("realms", p.realm, "discovered in play");
  p.covenant = typeof p.covenant === "string" ? p.covenant : "liquid-ward";
  if (p.occupation !== null) {
    const o = isObj(p.occupation) ? p.occupation : null;
    p.occupation = o
      ? {
          path: String(o.path ?? "freelance"),
          title: String(o.title ?? "freelancer"),
          employer: String(o.employer ?? "self"),
          rank: Math.max(0, Math.min(5, Math.round(fin(o.rank, 0)))),
          wage: Math.round(Math.max(-1e6, Math.min(1e6, fin(o.wage, 0)))),
          ...(o.backstory === true ? { backstory: true } : {}),
        }
      : null;
  }
  p.assets = (Array.isArray(p.assets) ? p.assets : [])
    .map((a) => (typeof a === "string" ? { name: a, kind: "asset", income: 0 } : a))
    .filter((a) => isObj(a) && a.name)
    .map((a) => ({ name: String(a.name), kind: String(a.kind ?? "asset"), income: Math.round(Math.max(-1e6, Math.min(1e6, fin(a.income, 0)))), ...(a.notes ? { notes: String(a.notes) } : {}) }));
  p.inventory = (Array.isArray(p.inventory) ? p.inventory : [])
    .map((i) => (typeof i === "string" ? { name: i, qty: 1 } : i))
    .filter((i) => isObj(i) && i.name)
    .map((i) => ({ name: String(i.name), qty: Math.round(fin(i.qty, 1)), ...(i.notes ? { notes: String(i.notes) } : {}) }))
    .filter((i) => i.qty > 0);
  for (const k of ["augments", "conditions"] as const) p[k] = (Array.isArray(p[k]) ? p[k] : []).filter((x) => x != null).map(String);
  const rep: Record<string, number> = Object.create(null);
  for (const [f, v] of Object.entries(numMap(p.reputation, -3, 3))) {
    const id = auto("factions", f, "emerged in play");
    if (id) rep[id] = Math.max(-3, Math.min(3, (rep[id] ?? 0) + v));
  }
  p.reputation = { ...Object.fromEntries(Object.keys(reg.factions).map((f) => [f, 0])), ...rep };
  p.heat = numMap(p.heat, 0, 5);
  const fr: Record<string, unknown> = isObj(p.frontier) ? p.frontier : {};
  const frontier: Record<string, number> = {};
  for (const [k, v] of Object.entries(fr)) {
    // migrate the old {depth, layer} shape
    const key = k === "depth" ? "physical" : k === "layer" ? "manifold" : k;
    frontier[key] = Math.max(frontier[key] ?? 0, Math.abs(Math.round(fin(v, 0))));
  }
  p.frontier = frontier;
  p.clues = isObj(p.clues) ? Object.fromEntries(Object.entries(p.clues).map(([k, v]) => [k, String(v)])) : {};
  p.flags = isObj(p.flags) ? p.flags : {};
  const arc: Record<string, unknown> = isObj(p.arc) ? p.arc : {};
  const comp: Record<string, unknown> = isObj(arc.compass) ? arc.compass : {};
  p.arc = {
    compass: Object.fromEntries(COMPASS_AXES.map((k) => [k, Math.max(-5, Math.min(5, Math.round(fin(comp[k], 0))))])) as Record<CompassAxis, number>,
    moments: Array.isArray(arc.moments) ? arc.moments.map(String).slice(-20) : [],
  };
  // keep each flag that serializes on its own; drop (or coerce) only the bad ones
  for (const [k, v] of Object.entries(p.flags)) {
    try {
      const j = JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? Number(x) : x));
      if (j === undefined) delete p.flags[k];
      else p.flags[k] = JSON.parse(j);
    } catch {
      delete p.flags[k];
    }
  }

  // clock
  const c = isObj(state.clock) ? state.clock : ({} as GameTime);
  state.clock = { day: Math.max(1, Math.round(fin(c.day, 1))), minute: Math.min(1439, Math.max(0, Math.round(fin(c.minute, 0)))) };
  state.turn = Math.max(0, Math.round(fin(state.turn, 0)));

  // sim
  const s = (isObj(state.sim) ? state.sim : {}) as unknown as Record<string, unknown> & Sim;
  s.clocks = (Array.isArray(s.clocks) ? s.clocks : [])
    .filter((k) => isObj(k) && k.id)
    .map((k) => {
      const segments = Math.max(1, Math.round(fin(k.segments, 4)));
      return {
        ...k,
        id: String(k.id),
        faction: String(k.faction ?? "unknown"),
        name: String(k.name ?? k.id),
        segments,
        filled: Math.max(0, Math.min(segments, Math.round(fin(k.filled, 0)))),
        perDay: Math.max(0, fin(k.perDay, 0.4)),
        visibility: typeof k.visibility === "string" && k.visibility ? k.visibility : "hidden",
        onFill: String(k.onFill ?? `${k.name ?? k.id} comes to pass`),
        gate: undefined,
        ...(Number.isFinite(Number(k.gate)) && Number(k.gate) > 0 ? { gate: Math.round(Number(k.gate)) } : {}),
      };
    });
  s.threads = (Array.isArray(s.threads) ? s.threads : [])
    .filter((t) => isObj(t) && t.id)
    .map((t) => ({
      ...t,
      id: String(t.id),
      title: String(t.title ?? t.id),
      kind: typeof t.kind === "string" && normId(t.kind) ? normId(t.kind) : "personal",
      status: (["active", "dormant", "resolved", "failed"] as const).includes(t.status) ? t.status : "active",
      stage: Math.max(0, Math.round(fin(t.stage, 0))),
      next: String(t.next ?? ""),
      beats: Array.isArray(t.beats) ? t.beats.map(String) : [],
      involves: Array.isArray(t.involves) ? t.involves.map(String) : [],
      known: Boolean(t.known),
      lastTurn: Math.round(fin(t.lastTurn, 0)),
    }));
  s.events = (Array.isArray(s.events) ? s.events : []).filter((e) => isObj(e) && e.id && e.text);
  s.tension = Math.max(0, Math.min(10, fin(s.tension, 3)));
  s.quiet = Math.max(0, Math.round(fin(s.quiet, 0)));
  s.reveals = numMap(s.reveals, 0, 99);
  for (const f of Object.keys(s.reveals)) auto("factions", f, "revealed in play");
  for (const t of s.threads) auto("threadKinds", t.kind, "a kind of story that emerged in play");
  for (const c of s.clocks) auto("factions", c.faction, "acts through its own clock");
  // never reuse an event id, even if nextId was lost
  const maxEv = s.events.reduce((m, e) => Math.max(m, Number(/^ev(\d+)$/.exec(String(e.id))?.[1] ?? 0)), 0);
  s.nextId = Math.max(1, maxEv + 1, Math.round(fin(s.nextId, 0)));
  s.sceneTurns = Math.max(0, Math.round(fin(s.sceneTurns, 0)));
  s.sceneLoc = typeof s.sceneLoc === "string" ? s.sceneLoc : "";
  s.offscreen = Array.isArray(s.offscreen) ? s.offscreen.map(String).slice(-5) : [];
  s.agenda = (Array.isArray(s.agenda) ? s.agenda : [])
    .filter((a) => isObj(a) && a.text)
    .map((a, i) => ({ id: String(a.id || `ag${i + 1}`), text: String(a.text).slice(0, 300), due: Math.round(fin(a.due, 0)) }))
    .slice(-30);
  s.offPath = Math.max(0, Math.round(fin(s.offPath, 0)));
  s.mysteryPull = Math.max(0, Math.round(fin(s.mysteryPull, 0)));
  s.careerTurn = Math.max(0, Math.round(fin(s.careerTurn, 0)));
  s.failStreak = Math.max(0, Math.round(fin(s.failStreak, 0)));
  s.lastMomentTurn = Math.max(0, Math.round(fin(s.lastMomentTurn, 0)));
  s.gateStall = Math.max(0, Math.round(fin(s.gateStall, 0)));
  delete (s as unknown as Record<string, unknown>).ladder; // superseded by career
  s.replan = typeof s.replan === "string" && s.replan ? s.replan : null;
  if (s.career && !(isObj(s.career) && isObj(s.career.position))) s.career = null;
  if (s.career) {
    const c = s.career;
    c.title = String(c.title ?? "");
    c.position = { title: String(c.position.title ?? "nobody"), wage: Math.round(fin(c.position.wage, 0)), employer: String(c.position.employer ?? "self") };
    c.history = Array.isArray(c.history) ? c.history.map(String).slice(-30) : [];
    c.branches = (Array.isArray(c.branches) ? c.branches : [])
      .filter((x) => isObj(x) && x.direction)
      .map((x, i) => ({
        id: String(x.id ?? `b${i + 1}`),
        direction: String(x.direction),
        title: String(x.title ?? x.direction),
        wage: Math.round(fin(x.wage, 0)),
        milestone: String(x.milestone ?? ""),
        ...(x.fits ? { fits: String(x.fits) } : {}),
      }))
      .filter((x, i, all) => all.findIndex((y) => y.id === x.id) === i);
    // keep at most 8: player-invented (-x) branches first, then the newest planned ones
    if (c.branches.length > 8) c.branches = [...c.branches.filter((b) => b.id.includes("-x")), ...c.branches.filter((b) => !b.id.includes("-x"))].slice(0, 8);
    if (c.firstRung && !isObj(c.firstRung)) c.firstRung = null;
    c.seq = Math.max(Math.round(fin(c.seq, 0)), c.history.length);
  }
  s.chronicle = (Array.isArray(s.chronicle) ? s.chronicle : [])
    .filter((c) => isObj(c) && typeof c.text === "string" && c.text.trim())
    .map((c) => ({ t: Math.max(0, Math.round(fin(c.t, 0))), text: String(c.text).slice(0, 400) }))
    .slice(-CHRONICLE_MAX);
  s.canon = (Array.isArray(s.canon) ? s.canon : [])
    .filter((c) => isObj(c) && typeof c.fact === "string" && c.fact.trim())
    .map((c) => ({ t: Math.max(0, Math.round(fin(c.t, 0))), fact: String(c.fact).slice(0, 300) }))
    .slice(-CANON_MAX);
  s.correction = typeof s.correction === "string" && s.correction.trim() ? s.correction.slice(0, 600) : null;
  s.prevLoc = typeof s.prevLoc === "string" ? s.prevLoc : "";
  s.locSince = Math.max(0, Math.round(fin(s.locSince, 0)));
  s.rumors = (Array.isArray(s.rumors) ? s.rumors : []).filter((r) => isObj(r) && typeof r.text === "string" && typeof r.from === "string" && Number.isFinite(r.at)).map((r) => ({ text: String(r.text).slice(0, 300), from: String(r.from), at: Number(r.at), reached: Array.isArray(r.reached) ? r.reached.filter((x: unknown): x is string => typeof x === "string") : [] })).slice(-30);
  s.timeline = (Array.isArray(s.timeline) ? s.timeline : []).filter((e) => isObj(e) && Number.isFinite(e.at) && typeof e.what === "string").map((e) => ({ at: Math.round(Number(e.at)), what: String(e.what).slice(0, 240), ...(e.hidden === true ? { hidden: true } : {}), ...(e.approx === true ? { approx: true } : {}), t: Math.max(0, Math.round(fin(e.t, 0))) })).sort((a, b) => a.at - b.at).slice(-150);
  s.schedules = isObj(s.schedules) ? Object.fromEntries(Object.entries(s.schedules as Record<string, unknown>).filter(([, v]) => isObj(v) && Array.isArray((v as { steps?: unknown }).steps)).map(([k, v]) => {
    const o = v as { goal?: unknown; steps: unknown[]; planned?: unknown; mem?: unknown };
    const steps = o.steps.filter((x): x is { at: number; what: string; where?: unknown; done?: unknown; warned?: unknown } => isObj(x) && Number.isFinite((x as { at?: unknown }).at) && typeof (x as { what?: unknown }).what === "string").map((x) => ({ at: Number(x.at), what: String(x.what).slice(0, 200), ...(typeof x.where === "string" ? { where: x.where } : {}), ...(x.done === true ? { done: true } : {}), ...(x.warned === true ? { warned: true } : {}) })).slice(0, 8);
    return [k, { goal: String(o.goal ?? "").slice(0, 120), steps, planned: Math.round(fin(o.planned, 0)), mem: Math.round(fin(o.mem, 0)) }];
  })) : {};
  s.beats = (Array.isArray(s.beats) ? s.beats : []).filter((b) => isObj(b) && typeof b.changes === "string").map((b) => ({ t: Math.round(fin(b.t, 0)), changes: String(b.changes).slice(0, 200), outcome: String(b.outcome ?? "").slice(0, 200), ...(typeof b.progress === "string" ? { progress: b.progress.slice(0, 200) } : {}) })).slice(-6);
  s.ops = (Array.isArray(s.ops) ? s.ops : []).filter((o): o is Op => isObj(o) && typeof o.op === "string" && Array.isArray(o.a)).map((o) => ({ op: o.op, t: Math.round(fin(o.t, 0)), a: o.a }));
  s.hooks = (Array.isArray(s.hooks) ? s.hooks : []).filter((x): x is Hook => isObj(x) && typeof x.id === "string" && typeof x.q === "string").map((x) => ({ id: x.id, q: x.q.slice(0, 160), opened: Math.round(fin(x.opened, 0)), last: Math.round(fin(x.last, 0)), ...(isObj(x.closed) ? { closed: { t: Math.round(fin(x.closed.t, 0)), answer: String(x.closed.answer ?? "").slice(0, 200) } } : {}) }));
  if (!isObj(s.spot) || typeof s.spot.at !== "string" || typeof s.spot.loc !== "string") delete s.spot;
  s.worldNotes = (Array.isArray(s.worldNotes) ? s.worldNotes : []).filter((x): x is string => typeof x === "string").slice(-6);
  s.visits = isObj(s.visits) ? Object.fromEntries(Object.entries(s.visits).filter(([k, v]) => typeof k === "string" && Number.isFinite(v)).slice(-200)) as Record<string, number> : {};
  s.turnSpent = Math.max(0, fin(s.turnSpent, 0));
  if (typeof s.moveLock !== "boolean") delete s.moveLock;
  if (typeof s.moneyNotice !== "string") delete s.moneyNotice;
  if (!isObj(s.people)) delete s.people;
  else
    for (const [id, p] of Object.entries(s.people as Record<string, any>)) {
      if (!isObj(p) || typeof p.name !== "string") {
        delete (s.people as Record<string, unknown>)[id];
        continue;
      }
      p.id = id;
      p.descriptor = typeof p.descriptor === "string" ? p.descriptor : "the stranger";
      p.known = p.known === true;
      p.met = p.met === true;
    }
  if (s.turnCap != null) s.turnCap = Math.max(0, fin(s.turnCap, 0));
  s.dice = isObj(s.dice) ? { seed: Math.round(fin(s.dice.seed, 1)) >>> 0, n: Math.max(0, Math.round(fin(s.dice.n, 0))) } : undefined;
  if (!s.dice) delete s.dice;
  s.spotlight = Array.isArray(s.spotlight) ? s.spotlight.filter((x) => x === "path" || x === "other").slice(-8) : [];
  state.sim = s;
  if (!Array.isArray(state.recent)) state.recent = [];
  if (state.history !== undefined && !Array.isArray(state.history)) delete state.history;
  repairMode(state);
  ensureSerializable(state);
}

const MODE_KINDS = ["creation", "explore", "dialogue", "combat", "dead", "scene"];
/**
 * The game mode is only supposed to change through send(), but a save or DM
 * code can still leave it malformed. Anything invalid falls back to explore
 * (never to a state that would brick the campaign).
 */
export function repairMode(state: GameState): void {
  const m = state.mode as unknown as Record<string, unknown>;
  const explore = () => ((state as { mode: unknown }).mode = { kind: "explore" });
  if (!isObj(m) || !MODE_KINDS.includes(String(m.kind))) return void explore();
  switch (m.kind) {
    case "combat": {
      const enemies = (Array.isArray(m.enemies) ? m.enemies : [])
        .filter((e): e is Record<string, unknown> => isObj(e) && typeof e.name === "string" && e.name.trim() !== "" && fin(e.hp, 0) > 0)
        .map((e) => {
          const hp = Math.round(fin(e.hp, 1));
          return { name: String(e.name), hp, maxHp: Math.max(hp, Math.round(fin(e.maxHp, hp))), threat: Math.max(1, Math.round(fin(e.threat, 1))), ...(e.notes ? { notes: String(e.notes) } : {}) };
        });
      if (!enemies.length) return void explore();
      state.mode = { kind: "combat", enemies, round: Math.max(1, Math.round(fin(m.round, 1))) };
      return;
    }
    case "dialogue":
      if (typeof m.npc !== "string" || !m.npc.trim()) explore();
      return;
    case "scene":
      if (typeof m.type !== "string" || !m.type.trim()) return void explore();
      m.participants = Array.isArray(m.participants) ? m.participants.map(String) : [];
      return;
    case "dead":
      m.cause = String(m.cause ?? "unknown");
      return;
  }
}

const PLAYER_FIELDS = new Set([
  "name", "pronouns", "background", "hp", "maxHp", "credits", "debt", "stats", "location", "realm", "covenant", "occupation",
  "assets", "inventory", "augments", "conditions", "reputation", "heat", "renown", "frontier", "clues", "arc", "flags", "restores",
]);

/**
 * The state must survive both JSON (saves) and structuredClone (turn
 * snapshots). DM code can leave cycles, BigInts or functions anywhere; rebuild
 * only what's broken: cycles dropped, BigInt -> number, functions/symbols
 * dropped. Everything else is kept.
 */
function ensureSerializable(state: GameState): void {
  try {
    JSON.stringify(state);
    structuredClone(state);
    return;
  } catch {
    /* rebuild below */
  }
  const seen = new WeakSet<object>();
  const clean = JSON.parse(
    JSON.stringify(state, (_k, v) => {
      if (typeof v === "bigint") return Number(v);
      if (typeof v === "function" || typeof v === "symbol") return undefined;
      if (v && typeof v === "object") {
        if (seen.has(v)) return undefined;
        seen.add(v);
      }
      return v;
    }),
  ) as GameState;
  for (const k of Object.keys(state) as Array<keyof GameState>) delete (state as Partial<GameState>)[k];
  Object.assign(state, clean);
}

// ---------------------------------------------------------------------------
// Long memory: chronicle (what happened, turn by turn) and canon (facts that
// must hold). Both are bounded and shown to the DM every turn.
// ---------------------------------------------------------------------------
const normFact = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim();
function overlap(a: string, b: string): number {
  const words = (t: string) => normFact(t).split(" ").filter((w) => w.length > 2 || /\d/.test(w));
  const A = new Set(words(a));
  const B = new Set(words(b));
  if (!A.size || !B.size) return 0;
  // different numbers (stall 7 vs stall 14, 40 cycles vs 60) are different facts
  const nums = (S: Set<string>) => [...S].filter((w) => /\d/.test(w)).sort().join(" ");
  if (nums(A) !== nums(B)) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / Math.min(A.size, B.size);
}

export function addChronicle(state: GameState, text: string): void {
  record(state, "chron", [text]);
  const t = String(text ?? "").replace(/\s+/g, " ").trim().slice(0, 400);
  if (!t) return;
  const c = (state.sim.chronicle ??= []);
  if (c.some((x) => x.t === state.turn && x.text === t)) return;
  c.push({ t: state.turn, text: t });
  if (c.length > CHRONICLE_MAX) c.splice(0, c.length - CHRONICLE_MAX);
}

/** Record an established fact. A near-duplicate replaces the older wording. Returns false if empty. */
export function addCanon(state: GameState, fact: string): boolean {
  record(state, "canon", [fact]);
  const f = String(fact ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
  if (f.length < 4) return false;
  const c = (state.sim.canon ??= []);
  const i = c.findIndex((x) => normFact(x.fact) === normFact(f) || overlap(x.fact, f) >= 0.8);
  if (i >= 0) c.splice(i, 1);
  c.push({ t: state.turn, fact: f });
  if (c.length > CANON_MAX) c.splice(0, c.length - CANON_MAX);
  return true;
}

/** Retire facts that are no longer true (matched by substring, or by strong word overlap). Returns how many. */
export function retireCanon(state: GameState, match: string): number {
  record(state, "retire", [match]);
  const m = normFact(String(match ?? ""));
  if (m.length < 4) return 0;
  const c = state.sim.canon ?? [];
  const keep = c.filter((x) => !(normFact(x.fact).includes(m) || overlap(x.fact, match) >= 0.8));
  const n = c.length - keep.length;
  state.sim.canon = keep;
  return n;
}
