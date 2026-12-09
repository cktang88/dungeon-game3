/**
 * Save slots: one SQLite file per save (saves/<slot>/world.db) holding every
 * world entity, the search index, the link graph and the game state.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { newGame } from "./seed.js";
import { START_LOCATION } from "./sandbox.js";
import { repairState, type GameState } from "./state.js";
import { seedTimeline } from "./timeline.js";
import { seedHooks } from "./hooks.js";
import { migrateToLog } from "./replay.js";
import { createRequire } from "node:module";
import { CorruptValueError, World } from "./world.js";

const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const LORE_DIR = path.join(ROOT, "lore");
export const SEED_DIR = path.join(ROOT, "seed", "world");

export interface Game {
  world: World;
  state: GameState;
  save(): boolean;
}

export function dbPath(saveDir: string) {
  return path.join(saveDir, "world.db");
}

export interface SaveInfo {
  name: string;
  clock: GameState["clock"] | null;
  turn: number;
  corrupt?: boolean;
}

/**
 * Look at a save WITHOUT opening it for writing (no schema changes, no lore
 * re-index, no lock contention with a game in progress). null = no save here.
 */
export function peekSave(saveDir: string): SaveInfo | null {
  const file = dbPath(saveDir);
  if (!fs.existsSync(file)) return null;
  let db: InstanceType<typeof DatabaseSync> | null = null;
  try {
    db = new DatabaseSync(file, { readOnly: true });
    const row = db.prepare("select v from kv where k = 'state'").get() as { v: string } | undefined;
    if (!row) {
      const n = (db.prepare("select count(*) as n from entities").get() as { n: number } | undefined)?.n ?? 0;
      return n ? { name: "", clock: null, turn: 0, corrupt: true } : null;
    }
    try {
      const st = JSON.parse(row.v) as Partial<GameState>;
      return { name: String(st?.player?.name ?? ""), clock: (st?.clock as GameState["clock"]) ?? null, turn: Number(st?.turn) || 0 };
    } catch {
      return { name: "", clock: null, turn: 0, corrupt: true };
    }
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

export function hasSave(saveDir: string): boolean {
  return peekSave(saveDir) !== null;
}

/**
 * Open a save; `fresh` wipes it and starts a new game from the seed world.
 * An existing save is never silently replaced: old versions are migrated by
 * repairState, and an unreadable state is backed up and reported.
 */
export function openGame(saveDir: string, fresh = false): Game {
  if (fresh) for (const f of ["world.db", "world.db-wal", "world.db-shm"]) fs.rmSync(path.join(saveDir, f), { force: true });
  const world = new World(dbPath(saveDir), LORE_DIR);
  let state: GameState | null;
  try {
    state = world.getKV<GameState>("state");
  } catch (e) {
    if (!(e instanceof CorruptValueError)) throw e;
    const raw = (world.db.prepare("select v from kv where k = 'state'").get() as { v: string }).v;
    world.db.prepare("insert into kv(k, v) values (?, ?) on conflict(k) do update set v = excluded.v").run(`state.corrupt.${Date.now()}`, JSON.stringify(raw));
    world.close();
    throw new Error(`The save at ${saveDir} has a corrupt game state (backed up inside the save as state.corrupt.*). Start a new game in another slot, or repair it by hand.`);
  }
  if (!state || typeof state !== "object") {
    // only a brand-new world gets the seed documents (never import over a world in progress)
    if (world.count() === 0) world.importDir(SEED_DIR);
    state = newGame();
    world.setKV("state", state);
  } else if ((state as { version?: unknown }).version !== 2) {
    (state as { version: number }).version = 2; // older/odd versions: migrate in place via repairState
  }
  const s = state;
  repairState(s, { location: START_LOCATION }); // older or damaged saves load clean
  // the story log is the truth for what happened; a save from before it moves its story into it once
  migrateToLog(s, world);
  seedTimeline(s); // the player's own backstory times, fixed before anyone can invent others (no-op once set)
  seedHooks(s); // the premise's own open question
  // saves from before the familiar had a page get one (it only adds a document; nothing in play changes)
  if (!world.exists("familiar.md") && fs.existsSync(path.join(SEED_DIR, "familiar.md"))) world.write("familiar.md", fs.readFileSync(path.join(SEED_DIR, "familiar.md"), "utf8"));
  return {
    world,
    state: s,
    /** Repair, then persist. Returns false (and keeps playing) if the state can't be written. */
    save: () => {
      try {
        repairState(s, { location: START_LOCATION });
        world.setKV("state", s);
        return true;
      } catch (e) {
        console.error(`\n[save failed: ${e instanceof Error ? e.message : e}]`);
        return false;
      }
    },
  };
}
