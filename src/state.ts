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

export function clockString(c: GameTime): string {
  const h = Math.floor(c.minute / 60);
  const m = c.minute % 60;
  return `Day ${c.day}, ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
