import type { Mode } from "./machine.js";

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
  stats: Record<Stat, number>;
  location: string;
  realm: "physical" | "manifold";
  covenant: string; // faction id of primary Covenant
  occupation: Occupation | null;
  assets: Asset[];
  inventory: Item[];
  augments: string[]; // body mods, familiar, interfaces
  conditions: string[];
  reputation: Record<string, number>; // faction id -> -3..3
  heat: Record<string, number>; // jurisdiction/faction -> 0..5 law/enemy attention
  renown: number; // overall standing; tiers in RENOWN_TIERS
  frontier: { depth: number; layer: number }; // deepest physical depth (<=0), furthest Manifold layer (>=0)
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
  visibility: "hidden" | "rumored" | "known";
  onFill: string; // what happens when it fills
  done?: boolean;
}

/** An ongoing story line: the spine (mystery), faction conflicts, the player's own arcs. */
export interface Thread {
  id: string;
  title: string;
  kind: "spine" | "faction" | "personal" | "path";
  status: "active" | "dormant" | "resolved" | "failed";
  stage: number;
  next: string; // the next beat that could happen
  beats: string[]; // what has happened so far
  involves: string[]; // faction ids / entity paths
  known: boolean; // does the player know this thread exists?
  lastTurn: number;
}

export interface WorldEvent {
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
  replan?: string | null; // set when a career milestone was achieved; the planner re-plans in the background
  spotlight?: Array<"path" | "other">; // which kind of thread each recent beat advanced
}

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
}

export const RENOWN_TIERS = [
  { min: 0, name: "Nobody", reach: "your street, your friends" },
  { min: 10, name: "Local", reach: "your district knows your name; small favors, small enemies" },
  { min: 30, name: "Known", reach: "factions notice you; doors in the Spires and the Commons open; rivals appear" },
  { min: 70, name: "Notable", reach: "faction leaders deal with you; a Mind may take an interest; the news covers you" },
  { min: 150, name: "Powerful", reach: "you move Covenant politics; Minds negotiate with you; armies of forks or crews follow" },
  { min: 300, name: "Legendary", reach: "you can change what Saltgrave is; the Accord itself is in play" },
] as const;

export function tierOf(renown: number) {
  let t = 0;
  RENOWN_TIERS.forEach((x, i) => {
    if (renown >= x.min) t = i;
  });
  return { tier: t, ...RENOWN_TIERS[t] };
}

export const FACTIONS = [
  "civic-steward", "halden-ito", "the-exchange", "liquid-ward", "tidewardens", "lantern-compact", "the-unforked",
  "drowned-parish", "accord-registry", "accord-marshals", "slow-kitchens", "the-lyceum", "house-vey", "quiet-hands",
  "cartographers-lodge",
] as const;

/** What the city is doing at this hour (keeps narration consistent with the clock). */
export function dayPhase(c: GameTime): string {
  const h = Math.floor(c.minute / 60);
  if (h < 5) return "deep night: kitchens closed, streets near-empty, night shifts only";
  if (h < 7) return "dawn: first light, early kitchens lighting stoves, pump shift change";
  if (h < 11) return "morning: markets open, offices and the Registry working";
  if (h < 14) return "midday: lunch service, the city at its busiest";
  if (h < 17) return "afternoon: work hours, prep for dinner service";
  if (h < 21) return "evening: dinner rush on Kettle Street, crowds, sleeve-tourists";
  return "late evening: kitchens closing, bars and the Sump waking up";
}

export function clockString(c: GameTime): string {
  const h = Math.floor(c.minute / 60);
  const m = c.minute % 60;
  return `Day ${c.day}, ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const fin = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : d);
const numMap = (v: unknown, lo: number, hi: number): Record<string, number> =>
  isObj(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, Math.max(lo, Math.min(hi, Math.round(fin(x, 0))))]).filter(([, x]) => x !== 0)) : {};

/**
 * Repair anything the DM's code (or a bad save) left malformed: nulls,
 * strings in numeric fields, NaN, wrong shapes, circular objects. Runs after
 * every code execution and before every save, so one bad line of model code
 * can never brick a campaign.
 */
export function repairState(state: GameState, defaults: { location: string }): void {
  const p = state.player as unknown as Record<string, unknown> & Player;
  p.name = typeof p.name === "string" ? p.name : String(p.name ?? "");
  p.background = typeof p.background === "string" ? p.background : String(p.background ?? "");
  p.pronouns = typeof p.pronouns === "string" && p.pronouns.trim() ? p.pronouns : "they/them";
  p.maxHp = Math.max(1, Math.round(fin(p.maxHp, 10)));
  p.hp = Math.min(p.maxHp, Math.max(0, Math.round(fin(p.hp, p.maxHp))));
  p.credits = Math.max(0, Math.round(fin(p.credits, 0)));
  p.debt = Math.max(0, Math.round(fin(p.debt, 0)));
  p.renown = Math.max(0, Math.round(fin(p.renown, 0)));
  p.restores = Math.max(0, Math.round(fin(p.restores, 0)));
  const stats: Record<string, unknown> = isObj(p.stats) ? p.stats : {};
  p.stats = Object.fromEntries(STATS.map((s) => [s, Math.max(-2, Math.min(5, Math.round(fin(stats[s], 0))))])) as Record<Stat, number>;
  p.location = typeof p.location === "string" && p.location ? p.location : defaults.location;
  p.realm = p.realm === "manifold" ? "manifold" : "physical";
  p.covenant = typeof p.covenant === "string" ? p.covenant : "liquid-ward";
  if (p.occupation !== null) {
    const o = isObj(p.occupation) ? p.occupation : null;
    p.occupation = o
      ? {
          path: String(o.path ?? "freelance"),
          title: String(o.title ?? "freelancer"),
          employer: String(o.employer ?? "self"),
          rank: Math.max(0, Math.min(5, Math.round(fin(o.rank, 0)))),
          wage: Math.round(fin(o.wage, 0)),
        }
      : null;
  }
  p.assets = (Array.isArray(p.assets) ? p.assets : [])
    .filter((a) => isObj(a) && a.name)
    .map((a) => ({ name: String(a.name), kind: String(a.kind ?? "asset"), income: Math.round(fin(a.income, 0)), ...(a.notes ? { notes: String(a.notes) } : {}) }));
  p.inventory = (Array.isArray(p.inventory) ? p.inventory : [])
    .filter((i) => isObj(i) && i.name)
    .map((i) => ({ name: String(i.name), qty: Math.round(fin(i.qty, 1)), ...(i.notes ? { notes: String(i.notes) } : {}) }))
    .filter((i) => i.qty > 0);
  for (const k of ["augments", "conditions"] as const) p[k] = (Array.isArray(p[k]) ? p[k] : []).filter((x) => x != null).map(String);
  p.reputation = { ...Object.fromEntries(FACTIONS.map((f) => [f, 0])), ...numMap(p.reputation, -3, 3) };
  p.heat = numMap(p.heat, 0, 5);
  const fr: Record<string, unknown> = isObj(p.frontier) ? p.frontier : {};
  p.frontier = { depth: Math.min(0, Math.round(fin(fr.depth, 0))), layer: Math.max(0, Math.round(fin(fr.layer, 0))) };
  p.clues = isObj(p.clues) ? Object.fromEntries(Object.entries(p.clues).map(([k, v]) => [k, String(v)])) : {};
  p.flags = isObj(p.flags) ? p.flags : {};
  const arc: Record<string, unknown> = isObj(p.arc) ? p.arc : {};
  const comp: Record<string, unknown> = isObj(arc.compass) ? arc.compass : {};
  p.arc = {
    compass: Object.fromEntries(COMPASS_AXES.map((k) => [k, Math.max(-5, Math.min(5, Math.round(fin(comp[k], 0))))])) as Record<CompassAxis, number>,
    moments: Array.isArray(arc.moments) ? arc.moments.map(String).slice(-20) : [],
  };
  try {
    JSON.stringify(p.flags);
  } catch {
    p.flags = {}; // circular or unserializable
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
        visibility: (["hidden", "rumored", "known"] as const).includes(k.visibility) ? k.visibility : "hidden",
        onFill: String(k.onFill ?? `${k.name ?? k.id} comes to pass`),
      };
    });
  s.threads = (Array.isArray(s.threads) ? s.threads : [])
    .filter((t) => isObj(t) && t.id)
    .map((t) => ({
      ...t,
      id: String(t.id),
      title: String(t.title ?? t.id),
      kind: (["spine", "faction", "personal", "path"] as const).includes(t.kind) ? t.kind : "personal",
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
  s.reveals = numMap(s.reveals, 0, 3);
  s.nextId = Math.max(1, Math.round(fin(s.nextId, s.events.length + 1)));
  s.sceneTurns = Math.max(0, Math.round(fin(s.sceneTurns, 0)));
  s.sceneLoc = typeof s.sceneLoc === "string" ? s.sceneLoc : "";
  s.offscreen = Array.isArray(s.offscreen) ? s.offscreen.map(String).slice(-5) : [];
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
      .slice(0, 8);
    if (c.firstRung && !isObj(c.firstRung)) c.firstRung = null;
  }
  s.spotlight = Array.isArray(s.spotlight) ? s.spotlight.filter((x) => x === "path" || x === "other").slice(-8) : [];
  state.sim = s;
  if (!Array.isArray(state.recent)) state.recent = [];
}
