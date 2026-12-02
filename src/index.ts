#!/usr/bin/env node
/**
 * SALTGRAVE — terminal client.
 *   npm start                 new game or continue the "default" save
 *   npm start -- --save NAME  use another save slot
 *   npm start -- --debug      show the DM's code and results
 */
import path from "node:path";
import readline from "node:readline/promises";
import Anthropic from "@anthropic-ai/sdk";
import { MODEL, PROVIDER, REFEREE_ENABLED, REFEREE_MODEL } from "./config.js";
import { DungeonMaster } from "./dm.js";
import { ROOT, hasSave, openGame } from "./game.js";
import { clockString, tierOf } from "./state.js";
const args = process.argv.slice(2);
const saveArg = args.includes("--save") ? args[args.indexOf("--save") + 1] : undefined;
const saveName = saveArg && !saveArg.startsWith("--") ? saveArg : "default";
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
${c.dim("  2100. sixty years after the minds woke up. a city over a drowned city over something older.")}
${c.dim(`  DM: ${MODEL} via ${PROVIDER}   referee: ${REFEREE_ENABLED ? REFEREE_MODEL : "off"}`)}
`;

const HELP = `${c.yellow("Type anything.")} Be anyone. Work, scheme, build, love, steal, dive into the Manifold, descend into the drowned city.
Commands: /status  /sheet  /inv  /clues  /codex  /threads  /journal  /where  /export  /debug  /help  /quit`;

async function main() {
  console.log(BANNER);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  // Async iteration buffers lines typed or piped while a turn is running, and
  // ends cleanly on EOF (Ctrl-D), unlike rl.question().
  const lines = rl[Symbol.asyncIterator]();
  const ask = async (prompt: string): Promise<string | null> => {
    process.stdout.write(prompt);
    const r = await lines.next();
    return r.done ? null : String(r.value);
  };

  let freshStart = true;
  if (hasSave(saveDir)) {
    const peek = openGame(saveDir);
    const a = ((await ask(c.dim(`Save "${saveName}" found (${peek.state.player.name || "unnamed"}, ${clockString(peek.state.clock)}). Continue? [Y/n] `))) ?? "").trim().toLowerCase();
    peek.world.close();
    freshStart = a === "n" || a === "no";
  }
  const game = openGame(saveDir, freshStart);
  const { world, state } = game;
  const dm = new DungeonMaster(world, state);
  let showCode = debug;
  console.log(HELP + "\n");

  const play = async (input: string, system = false) => {
    process.stdout.write("\n");
    let streamed = false;
    const rolls: string[] = [];
    try {
      await dm.turn(input, {
        onText: (d) => {
          streamed = true;
          process.stdout.write(c.cyan(d));
        },
        onAudit: (changes) => {
          if (showCode) console.log(c.dim(`\n[ledger] ${changes.join("; ")}`));
        },
        onReferee: (v) => {
          if (showCode) console.log(c.dim(`[referee ${v.ms}ms] intent=${v.intent} stat=${v.stat} risk=${v.risk?.toFixed(2)} dc=${v.suggestedDc} plaus=${v.plausibility?.toFixed(2)} dictating=${v.dictating?.toFixed(2)}`));
        },
        onCode: (code, ok, out) => {
          for (const m of out.matchAll(/check (\w+) dc(\d+): d20=(\d+) total=(-?\d+) -> (SUCCESS|FAIL)/g)) {
            rolls.push(`${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[4]} vs ${m[2]} ${m[5] === "SUCCESS" ? "✓" : "✗"}${m[3] === "20" ? " (crit)" : m[3] === "1" ? " (fumble)" : ""}`);
          }
          if (!showCode) return void process.stdout.write(c.dim("·"));
          console.log(c.dim(`\n┌─ dm code ${ok ? "" : c.red("(error)")}\n${code}\n├─ result\n${out}\n└─`));
        },
      }, { system });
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
    if (rolls.length) process.stdout.write("\n" + c.dim(`⚄ ${rolls.join("   ")}`));
    process.stdout.write("\n\n");
    game.save(); // the background ledger audit is flushed (and saved) before the next turn / on quit
  };

  if (state.turn === 0) {
    await play(
      "New game. Open with a short cold open: night, a quiet Halden-Ito recovery room on Kettle Street, the sea audible, a gentle clinic Mind-voice, the feeling of 72 hours missing. Make it feel like 2100, not cyberpunk. Then, in character (the clinic voice or the player's own familiar waking up), ask who the player is.",
      true,
    );
  }

  while (true) {
    const p = state.player;
    const prompt = c.yellow(`${p.name || "?"} ${p.hp}/${p.maxHp}♥ ${p.credits}cyc ${p.realm !== "physical" ? "◇" : ""}[${state.mode.kind}] › `);
    if (state.mode.kind === "creation") {
      console.log(c.magenta("┌ CHARACTER CREATION ─────────────────────────────────────────────"));
      console.log(c.magenta("│ ") + "Tell the clinic who you are: your name (and pronouns), what you did before");
      console.log(c.magenta("│ ") + "the missing days, a vice, someone you'd die for, and what you want to become.");
      console.log(c.magenta("│ ") + c.dim("Anything you leave out, the city fills in. Your life can go anywhere from here."));
      console.log(c.magenta("└─────────────────────────────────────────────────────────────────"));
    }
    const raw = await ask(prompt);
    if (raw === null) break; // stdin closed (Ctrl-D / end of piped input)
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("/")) {
      const cmd = line.slice(1).split(/\s+/)[0].toLowerCase();
      if (cmd === "quit" || cmd === "exit") break;
      if (cmd === "help") console.log(HELP);
      else if (cmd === "save") {
        await dm.flush();
        if (game.save()) console.log(c.dim(`saved to ${saveDir}`));
      }
      else if (cmd === "status") {
        const t = tierOf(p.renown, state.sim.registry);
        console.log(c.dim([
          `${p.name || "?"} — ${p.occupation ? `${p.occupation.title} (${p.occupation.employer}, rank ${p.occupation.rank}, ${p.occupation.wage} cyc/day)` : "no occupation"}`,
          `renown ${p.renown}: ${t.name} — ${t.reach}`,
          `cycles ${p.credits}${p.debt ? `, debt ${p.debt}` : ""} · covenant ${p.covenant} · realm ${p.realm} · ${clockString(state.clock)}`,
          `frontier: ${Object.entries(p.frontier).map(([r, l]) => `${r} ${l}`).join(", ") || "surface only"}`,
          p.assets.length ? `assets: ${p.assets.map((a) => `${a.name} (${a.income >= 0 ? "+" : ""}${a.income}/day)`).join(", ")}` : "assets: none",
          Object.keys(p.heat).length ? `heat: ${Object.entries(p.heat).map(([k, v]) => `${k} ${v}`).join(", ")}` : "heat: none",
          `world: ${world.count()} places, people and things`,
        ].join("\n")));
      }
      else if (cmd === "codex") console.log(c.dim((world.read("codex.md") ?? "").split("\n").slice(-25).join("\n") || "  nothing yet"));
      else if (cmd === "threads") console.log(state.sim.threads.filter((t) => t.known).map((t) => `  ${c.magenta(t.title)} [${t.status}] ${t.beats.at(-1) ?? ""}`).join("\n") || c.dim("  none yet"));
      else if (cmd === "export") console.log(c.dim(`exported ${world.exportDir(path.join(saveDir, "export"))} documents to ${path.join(saveDir, "export")}`));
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
  // Shutdown: finish the background audit, save, close.
  await dm.flush();
  const ok = game.save();
  rl.close();
  world.close();
  console.log(c.dim(ok ? "Signal lost. Progress saved." : "Signal lost. (save failed — see above)"));
}

main();
