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
import { World } from "./world.js";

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

export function hasSave(saveDir: string): boolean {
  if (!fs.existsSync(dbPath(saveDir))) return false;
  const w = new World(dbPath(saveDir), LORE_DIR);
  const s = w.getKV<GameState>("state");
  w.close();
  return Boolean(s && s.version === 2);
}

/** Open a save; `fresh` wipes it and starts a new game from the seed world. */
export function openGame(saveDir: string, fresh = false): Game {
  if (fresh) for (const f of ["world.db", "world.db-wal", "world.db-shm"]) fs.rmSync(path.join(saveDir, f), { force: true });
  const world = new World(dbPath(saveDir), LORE_DIR);
  let state = world.getKV<GameState>("state");
  if (!state || state.version !== 2) {
    world.importDir(SEED_DIR);
    state = newGame();
    world.setKV("state", state);
  }
  const s = state;
  repairState(s, { location: START_LOCATION }); // older or damaged saves load clean
  return {
    world,
    state: s,
    /** Repair, then persist. Returns false (and keeps playing) if the state can't be written. */
    save: () => {
      repairState(s, { location: START_LOCATION });
      try {
        world.setKV("state", s);
        return true;
      } catch (e) {
        console.error(`\n[save failed: ${e instanceof Error ? e.message : e}]`);
        return false;
      }
    },
  };
}
