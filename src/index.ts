#!/usr/bin/env node
/**
 * SALTGRAVE — terminal client.
 *   npm run cli                 new game or continue the "default" save
 *   npm run cli -- --save NAME  use another save slot
 *   npm run cli -- --debug      show the DM's code and results
 */
import path from "node:path";
import readline from "node:readline/promises";
import Anthropic from "@anthropic-ai/sdk";
import { MODEL, PROVIDER, REFEREE_ENABLED, REFEREE_MODEL } from "./config.js";
import { DungeonMaster } from "./dm.js";
import { ROOT, openGame, peekSave } from "./game.js";
import { mockClient } from "./mock.js";
import { publicText } from "./public.js";
import { clockString, tierOf } from "./state.js";
import { OPENING } from "./machine.js";
const args = process.argv.slice(2);
const eqSave = args.find((a) => a.startsWith("--save="))?.slice("--save=".length);
const saveArg = eqSave ?? (args.includes("--save") ? args[args.indexOf("--save") + 1] : undefined);
const saveName = saveArg && !saveArg.startsWith("--") ? saveArg : "default";
if (!/^[\w-]{1,64}$/.test(saveName)) {
  console.error(`Save names may use letters, digits, - and _ (max 64 chars). Got: ${JSON.stringify(saveName.slice(0, 80))}`);
  process.exit(2);
}
const debug = args.includes("--debug");
const MOCK = process.env.DM_MOCK === "1";
const saveDir = path.join(ROOT, "saves", saveName);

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
${c.dim("  2100. sixty years after the minds woke up. a city built on its dead, and something older under that.")}
${c.dim(`  DM: ${MODEL} via ${PROVIDER}   referee: ${REFEREE_ENABLED ? REFEREE_MODEL : "off"}`)}
`;

const HELP = `${c.yellow("Type anything.")} Be anyone. Work, scheme, build, love, steal, dive into the Manifold, descend into the sealed old city below.
Moves: /next (let the moment play out)  /skip (skip routine time to the next thing that matters)
Commands: /status  /sheet  /inv  /people  /clues  /codex  /threads  /journal  /where  /save  /export  /debug  /help  /quit`;

async function main() {
  console.log(BANNER);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  // Async iteration buffers lines typed or piped while a turn is running, and
  // ends cleanly on EOF (Ctrl-D), unlike rl.question().
  const lines = rl[Symbol.asyncIterator]();
  let pendingNext: Promise<IteratorResult<string>> | null = null;
  const nextLine = () => (pendingNext ??= lines.next());
  const ask = async (prompt: string): Promise<string | null> => {
    process.stdout.write(prompt);
    const r = await nextLine();
    pendingNext = null;
    return r.done ? null : String(r.value);
  };
  /** Lines that arrive within ~40ms of each other (a paste), excluding commands. */
  const drainPasted = async (): Promise<string[]> => {
    const extra: string[] = [];
    for (;;) {
      const r = await Promise.race([nextLine(), new Promise<null>((res) => setTimeout(() => res(null), 40))]);
      if (!r || r.done) return extra;
      pendingNext = null;
      const v = String(r.value);
      if (v.trim().startsWith("/")) {
        // a command after the paste: put it back for the main loop
        pendingNext = Promise.resolve({ value: v, done: false });
        return extra;
      }
      extra.push(v);
    }
  };

  let freshStart = true;
  const peek = peekSave(saveDir);
  if (peek) {
    const what = peek.corrupt ? "damaged" : `${peek.name || "unnamed"}, ${peek.clock ? clockString(peek.clock) : "?"}`;
    const a = ((await ask(c.dim(`Save "${saveName}" found (${what}). Continue? [Y/n] `))) ?? "").trim().toLowerCase();
    freshStart = a === "n" || a === "no";
  }
  const game = openGame(saveDir, freshStart);
  const { world, state } = game;
  // DM_MOCK=1: fully offline (no API calls at all), same as the web server.
  const dm = MOCK ? new DungeonMaster(world, state, mockClient(), async () => null, null, false) : new DungeonMaster(world, state);
  let shuttingDown = false;
  const shutdown = async (why: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    await dm.flush(5000).catch(() => {});
    const ok = game.save();
    try {
      rl.close();
      world.close();
    } catch {
      /* already closed */
    }
    console.log(c.dim(`\n${why} ${ok ? "Progress saved." : "(save failed — see above)"}`));
  };
  process.on("SIGINT", () => void shutdown("Interrupted.").then(() => process.exit(130)));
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
        onReset: () => process.stdout.write(c.dim("\n[connection hiccup — retelling]\n")),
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
      } else if (err instanceof Anthropic.APIError && err.status === 402) {
        console.log(c.red("\nThe API key is out of credits (402). Top it up, or run with DM_MOCK=1 to play offline."));
      } else if (err instanceof Anthropic.APIError) {
        const kind = err.status ?? (err.error as { error?: { type?: string } } | undefined)?.error?.type ?? "stream error";
        console.log(c.red(`\nAPI error (${kind}): ${err.message.slice(0, 300)}`));
        console.log(c.dim("Nothing from that turn was applied; try the action again."));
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
      OPENING,
      true,
    );
  }

  else if (state.recent.length) {
    // coming back to a save: where we left off, so the player is back in the scene at once
    const last = state.recent.at(-1)!;
    console.log(c.dim(`── previously (${clockString(state.clock)}) ──`));
    if (last.player && !last.player.startsWith("(")) console.log(c.yellow(`› ${last.player}`));
    console.log(c.cyan(last.dm) + "\n");
  }

  let creationBannerShown = false;
  while (true) {
    const p = state.player;
    const prompt = c.yellow(`${p.name || "?"} ${p.hp}/${p.maxHp}♥ ${p.credits}cyc ${p.realm !== "physical" ? "◇" : ""}[${state.mode.kind}] › `);
    if (state.mode.kind === "creation" && !creationBannerShown) {
      creationBannerShown = true;
      console.log(c.magenta("┌ CHARACTER CREATION ─────────────────────────────────────────────"));
      console.log(c.magenta("│ ") + "Tell the clinic who you are: a name is enough. Say more if you like");
      console.log(c.magenta("│ ") + "(pronouns, what you did before, what you want); the rest comes out in play.");
      console.log(c.magenta("└─────────────────────────────────────────────────────────────────"));
    }
    let raw = await ask(prompt);
    if (raw === null) break; // stdin closed (Ctrl-D / end of piped input)
    // A multi-line paste arrives as several lines within a few ms: treat it as one action.
    if (!raw.trim().startsWith("/")) raw = [raw, ...(await drainPasted())].join(" ");
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("/") && !/^\/(next|skip)$/i.test(line)) {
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
      // the DM's code reads secret lore: only visible when the game was started with --debug
      else if (cmd === "debug") debug ? (showCode = !showCode, console.log(c.dim(`dm code ${showCode ? "visible" : "hidden"}`))) : console.log(c.dim("start with --debug to see the DM's code (it shows hidden lore)"));
      else if (cmd === "sheet") {
        // Player-facing fields only: flags, mode internals (enemy notes) and DM bookkeeping stay hidden.
        const sheet = {
          name: p.name, pronouns: p.pronouns, background: p.background, hp: `${p.hp}/${p.maxHp}`, cycles: p.credits, debt: p.debt,
          stats: p.stats, realm: p.realm, covenant: p.covenant, occupation: p.occupation && { title: p.occupation.title, employer: p.occupation.employer, wage: p.occupation.wage },
          assets: p.assets, augments: p.augments, conditions: p.conditions,
          standing: Object.fromEntries(Object.entries(p.reputation).filter(([, v]) => v)), heat: p.heat,
          renown: `${p.renown} (${tierOf(p.renown, state.sim.registry).name})`, frontier: p.frontier, restores: p.restores,
          mode: state.mode.kind, time: clockString(state.clock),
        };
        console.log(c.dim(JSON.stringify(sheet, null, 2)));
      }
      else if (cmd === "inv") console.log(p.inventory.length ? p.inventory.map((i) => `  ${i.qty}× ${i.name}${i.notes ? c.dim(" — " + i.notes) : ""}`).join("\n") : c.dim("  pockets empty"));
      else if (cmd === "people") {
        // only who the player has actually met, as the player knows them (no hidden names, no secrets)
        const met = Object.values(state.sim.people ?? {}).filter((x) => x.met || x.knowsPlayer);
        console.log(met.length ? met.map((x) => `  ${c.magenta(x.known ? x.name : x.descriptor)}${x.dead ? c.dim(" (dead)") : ""}${x.location ? c.dim(` — last seen at ${(world.read(x.location) ?? "").match(/^name:\s*(.+)$/m)?.[1] ?? x.location.replace(/^.*\/|\.md$/g, "")}`) : ""}${x.knowsPlayer ? c.dim(` — ${x.knowsPlayer}`) : ""}`).join("\n") : c.dim("  nobody yet"));
      }
      else if (cmd === "clues") console.log(Object.entries(p.clues).map(([k, v]) => `  ${c.magenta(k)}: ${v}`).join("\n") || c.dim("  nothing yet"));
      else if (cmd === "journal") console.log(c.dim((world.read("journal.md") ?? "").split("\n").slice(-20).join("\n")));
      else if (cmd === "where") console.log(c.dim(publicText(world.read(p.location)) || p.location));
      else console.log(c.dim("unknown command — /help"));
      continue;
    }
    await play(line);
  }
  await shutdown("Signal lost.");
}

main().catch((err) => {
  console.error(c.red(`\nFatal: ${err instanceof Error ? err.message : String(err)}`));
  process.exit(1);
});
