import fs from "node:fs";
import path from "node:path";
import type { Mode } from "./machine.js";

export const STATS = ["body", "reflex", "tech", "wits", "nerve", "charm"] as const;
export type Stat = (typeof STATS)[number];

export interface Item {
  name: string;
  qty: number;
  notes?: string; // what it does, how it was made, quirks
}

export interface Player {
  name: string;
  background: string;
  hp: number;
  maxHp: number;
  credits: number;
  debt: number; // owed to Halden-Ito — mostly from Restore respawns
  stats: Record<Stat, number>;
  location: string; // world path of current location file
  inventory: Item[];
  cyberware: string[];
  conditions: string[]; // bleeding, wanted by Tidewardens, hungover, echo-haunted...
  reputation: Record<string, number>; // faction -> -3..+3
  clues: Record<string, string>; // clue id -> what the player learned
  flags: Record<string, unknown>; // free-form story state
  restores: number; // how many times they've been respawned from backup
}

export interface Clock {
  day: number;
  minute: number; // minutes since midnight
}

export interface GameState {
  version: 1;
  player: Player;
  mode: Mode;
  clock: Clock;
  turn: number;
  /** Plain-text recent exchanges, fed back each turn (older ones live in journal.md). */
  recent: Array<{ player: string; dm: string }>;
}

export function newGame(): GameState {
  return {
    version: 1,
    player: {
      name: "",
      background: "",
      hp: 10,
      maxHp: 10,
      credits: 40,
      debt: 0,
      stats: { body: 1, reflex: 1, tech: 1, wits: 1, nerve: 1, charm: 1 },
      location: "locations/saltgrave/ninefold-clinic.md",
      inventory: [],
      cyberware: ["Halden-Ito cortical jack (standard)", "retinal HUD (cheap, ad-supported)"],
      conditions: ["three days missing from memory"],
      reputation: { "halden-ito": 0, tidewardens: 0, "lantern-saints": 0, "static-kids": 0, "drowned-parish": 0 },
      clues: {},
      flags: {},
      restores: 0,
    },
    mode: { kind: "creation" },
    clock: { day: 1, minute: 23 * 60 + 40 },
    turn: 0,
    recent: [],
  };
}

export function clockString(c: Clock): string {
  const h = Math.floor(c.minute / 60);
  const m = c.minute % 60;
  return `Day ${c.day}, ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function saveState(dir: string, state: GameState): void {
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, "state.json.tmp");
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, path.join(dir, "state.json"));
}

export function loadState(dir: string): GameState | null {
  const f = path.join(dir, "state.json");
  if (!fs.existsSync(f)) return null;
  return JSON.parse(fs.readFileSync(f, "utf8")) as GameState;
}
