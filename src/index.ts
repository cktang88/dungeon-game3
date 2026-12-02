#!/usr/bin/env node
/**
 * SALTGRAVE — terminal client.
 *   npm start                 new game or continue the "default" save
 *   npm start -- --save NAME  use another save slot
 *   npm start -- --debug      show the DM's code and results
 */
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { MODEL, PROVIDER, REFEREE_ENABLED, REFEREE_MODEL } from "./config.js";
import { DungeonMaster } from "./dm.js";
import { clockString, loadState, newGame, saveState, type GameState } from "./state.js";
import { World, copyDir } from "./world.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const saveName = args.includes("--save") ? args[args.indexOf("--save") + 1] : "default";
const debug = args.includes("--debug");
const saveDir = path.join(ROOT, "saves", saveName.replace(/[^\w-]/g, "_"));

const c = {
  dim: (s: string) => `\x1b[2m${s}\x1b[0m`,
  cyan: (s: string) => `\x1b[36m${s}\x1b[0m`,
  magenta: (s: string) => `\x1b[35m${s}\x1b[0m`,
  yellow: (s: string) => `\x1b[33m${s}\x1b[0m`,
  red: (s: string) => `\x1b[31m${s}\x1b[0m`,
};

const BANNER = `
${c.magenta("  ███████  █████  ██      ████████  ██████  ██████   █████  ██    ██ ███████")}
${c.magenta("  ██      ██   ██ ██         ██    ██       ██   ██ ██   ██ ██    ██ ██     ")}
${c.cyan("  ███████ ███████ ██         ██    ██   ███ ██████  ███████ ██    ██ █████  ")}
${c.cyan("       ██ ██   ██ ██         ██    ██    ██ ██   ██ ██   ██  ██  ██  ██     ")}
${c.cyan("  ███████ ██   ██ ███████    ██     ██████  ██   ██ ██   ██   ████   ███████")}
${c.dim("  a city built on a drowned city built on something older.")}
${c.dim(`  DM: ${MODEL} via ${PROVIDER}   referee: ${REFEREE_ENABLED ? REFEREE_MODEL : "off"}`)}
`;

const HELP = `${c.yellow("Type anything.")} Walk, talk, hack, steal, build, lie, dive deeper.
Commands: /sheet  /inv  /clues  /journal  /where  /save  /debug  /help  /quit`;

function fresh(): GameState {
  fs.rmSync(path.join(saveDir, "world"), { recursive: true, force: true });
  copyDir(path.join(ROOT, "seed", "world"), path.join(saveDir, "world"));
  const s = newGame();
  saveState(saveDir, s);
  return s;
}

async function main() {
  console.log(BANNER);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

  let state = loadState(saveDir);
  if (state) {
    const a = (await rl.question(c.dim(`Save "${saveName}" found (${state.player.name || "unnamed"}, ${clockString(state.clock)}). Continue? [Y/n] `))).trim().toLowerCase();
    if (a === "n" || a === "no") state = fresh();
  } else state = fresh();

  const world = new World(path.join(saveDir, "world"), path.join(ROOT, "lore"));
  const dm = new DungeonMaster(world, state);
  let showCode = debug;
  console.log(HELP + "\n");

  const play = async (input: string) => {
    process.stdout.write("\n");
    let streamed = false;
    try {
      await dm.turn(input, {
        onText: (d) => {
          streamed = true;
          process.stdout.write(c.cyan(d));
        },
        onReferee: (v) => {
          if (showCode) console.log(c.dim(`[referee ${v.ms}ms] intent=${v.intent} stat=${v.stat} risk=${v.risk?.toFixed(2)} dc=${v.suggestedDc} plaus=${v.plausibility?.toFixed(2)} dictating=${v.dictating?.toFixed(2)}`));
        },
        onCode: (code, ok, out) => {
          if (!showCode) return void process.stdout.write(c.dim("·"));
          console.log(c.dim(`\n┌─ dm code ${ok ? "" : c.red("(error)")}\n${code}\n├─ result\n${out}\n└─`));
        },
      });
    } catch (err) {
      if (err instanceof Anthropic.AuthenticationError) {
        console.log(c.red(`\nCredentials rejected by ${PROVIDER}. Check OPENROUTER_API_KEY / ANTHROPIC_API_KEY.`));
        process.exit(1);
      } else if (err instanceof Anthropic.RateLimitError) {
        console.log(c.red("\nRate limited — wait a moment and try again."));
      } else if (err instanceof Anthropic.APIError) {
        console.log(c.red(`\nAPI error ${err.status}: ${err.message}`));
      } else {
        const msg = err instanceof Error ? err.message : String(err);
        console.log(c.red(`\n${msg}`));
        if (/authentication/i.test(msg)) {
          console.log(c.red("Set OPENROUTER_API_KEY (or ANTHROPIC_API_KEY) and start again."));
          process.exit(1);
        }
      }
    }
    if (!streamed) process.stdout.write(c.dim("(silence)"));
    process.stdout.write("\n\n");
    saveState(saveDir, state!);
  };

  if (state.turn === 0) {
    await play(
      "[New game. Open with a short, atmospheric cold open: rain, a clinic recovery bay at night, a feeling of something missing. Then, in character as a voice or a screen in the scene, ask who the player is.]",
    );
  }

  while (true) {
    const p = state.player;
    const prompt = c.yellow(`${p.name || "?"} ${p.hp}/${p.maxHp}♥ ¢${p.credits} [${state.mode.kind}] › `);
    let line: string;
    try {
      line = (await rl.question(prompt)).trim();
    } catch {
      break; // stdin closed
    }
    if (!line) continue;
    if (line.startsWith("/")) {
      const cmd = line.slice(1).split(/\s+/)[0].toLowerCase();
      if (cmd === "quit" || cmd === "exit") break;
      if (cmd === "help") console.log(HELP);
      else if (cmd === "save") (saveState(saveDir, state), console.log(c.dim(`saved to ${saveDir}`)));
      else if (cmd === "debug") (showCode = !showCode, console.log(c.dim(`dm code ${showCode ? "visible" : "hidden"}`)));
      else if (cmd === "sheet") console.log(c.dim(JSON.stringify({ ...p, clues: Object.keys(p.clues), mode: state.mode, time: clockString(state.clock) }, null, 2)));
      else if (cmd === "inv") console.log(p.inventory.length ? p.inventory.map((i) => `  ${i.qty}× ${i.name}${i.notes ? c.dim(" — " + i.notes) : ""}`).join("\n") : c.dim("  pockets empty"));
      else if (cmd === "clues") console.log(Object.entries(p.clues).map(([k, v]) => `  ${c.magenta(k)}: ${v}`).join("\n") || c.dim("  nothing yet"));
      else if (cmd === "journal") console.log(c.dim((world.read("journal.md") ?? "").split("\n").slice(-20).join("\n")));
      else if (cmd === "where") console.log(c.dim(world.read(p.location)?.split("\n## Secrets")[0] ?? p.location));
      else console.log(c.dim("unknown command — /help"));
      continue;
    }
    await play(line);
  }
  saveState(saveDir, state);
  rl.close();
  console.log(c.dim("Signal lost. Progress saved."));
}

main();
