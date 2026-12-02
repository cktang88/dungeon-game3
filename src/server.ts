#!/usr/bin/env node
/**
 * SALTGRAVE web UI server (local, single player).
 *   npm run web                  -> http://localhost:3000
 *   DM_MOCK=1 npm run web        -> offline mock DM (no API calls)
 *
 * Plain node:http, no framework. Turns stream to the browser as
 * newline-delimited JSON events over a fetch() response body.
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { MODEL, PROVIDER, REFEREE_ENABLED, REFEREE_MODEL } from "./config.js";
import { DungeonMaster } from "./dm.js";
import { ROOT, hasSave, openGame, type Game } from "./game.js";
import { mockClient } from "./mock.js";
import { referee } from "./referee.js";
import { clockString, compassLabel, dayPhase, nextTierMin, tierOf } from "./state.js";

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? "127.0.0.1";
const MOCK = process.env.DM_MOCK === "1";
const WEB = path.join(ROOT, "web");
const SAVES = path.join(ROOT, "saves");

const OPENING =
  "New game. Open with a short cold open: night, a quiet Halden-Ito recovery room on Kettle Street, the sea audible, a gentle clinic Mind-voice, the feeling of 72 hours missing. Make it feel like 2100, not cyberpunk. Then, in character (the clinic voice or the player's own familiar waking up), ask who the player is.";

interface Entry {
  role: "player" | "dm" | "system";
  text: string;
  rolls?: string[];
  at?: string;
}

let game: (Game & { slot: string; dm: DungeonMaster }) | null = null;
let busy = false;

const slotDir = (slot: string) => path.join(SAVES, slot.replace(/[^\w-]/g, "_").slice(0, 40) || "default");

function openSlot(slot: string, fresh: boolean) {
  if (game) {
    game.save();
    game.world.close();
  }
  const g = openGame(slotDir(slot), fresh);
  const dm = MOCK ? new DungeonMaster(g.world, g.state, mockClient(), async () => null, null) : new DungeonMaster(g.world, g.state, undefined, referee);
  game = { ...g, slot, dm };
}

function transcript(): Entry[] {
  return game?.world.getKV<Entry[]>("transcript") ?? [];
}
function pushTranscript(...e: Entry[]) {
  if (!game) return;
  const t = [...transcript(), ...e].slice(-400);
  game.world.setKV("transcript", t);
}

/** Everything the sidebar shows. Never includes DM-only secrets. */
function snapshot() {
  if (!game) return null;
  const { state, world } = game;
  const p = state.player;
  const reg = state.sim.registry;
  const tier = tierOf(p.renown, reg);
  const nextAt = nextTierMin(p.renown, reg);
  const locDoc = world.read(p.location) ?? "";
  const locName = /^name:\s*(.+)$/m.exec(locDoc)?.[1] ?? /^#\s+(.+)$/m.exec(locDoc)?.[1] ?? p.location;
  const locText = locDoc.replace(/^---[\s\S]*?---\s*/, "").split(/\n## Secrets/)[0].replace(/^#\s+.+\n/, "").trim();
  const C = state.sim.career;
  const lines = (doc: string | null) =>
    (doc ?? "")
      .split("\n")
      .filter((l) => l.startsWith("- "))
      .map((l) => l.slice(2));
  return {
    slot: game.slot,
    mock: MOCK,
    model: MOCK ? "offline mock" : MODEL,
    referee: !MOCK && REFEREE_ENABLED ? REFEREE_MODEL : null,
    turn: state.turn,
    mode: state.mode.kind,
    enemies: state.mode.kind === "combat" ? state.mode.enemies.map((e) => ({ name: e.name, frac: e.hp / e.maxHp })) : [],
    clock: clockString(state.clock),
    phase: dayPhase(state.clock).split(":")[0],
    player: {
      name: p.name,
      pronouns: p.pronouns,
      background: p.background,
      hp: p.hp,
      maxHp: p.maxHp,
      cycles: p.credits,
      debt: p.debt,
      stats: p.stats,
      realm: p.realm,
      covenant: p.covenant,
      occupation: p.occupation,
      assets: p.assets,
      inventory: p.inventory,
      augments: p.augments,
      conditions: p.conditions,
      reputation: Object.entries(p.reputation).filter(([, v]) => v).map(([k, v]) => ({ faction: k, value: v })),
      heat: Object.entries(p.heat).map(([k, v]) => ({ who: k, value: v })),
      frontier: p.frontier,
      clues: Object.entries(p.clues).map(([id, text]) => ({ id, text })),
    },
    renown: { value: p.renown, tier: tier.name, reach: tier.reach, next: nextAt ? { at: nextAt } : null, from: tier.min },
    scene: state.mode.kind === "scene" ? { type: state.mode.type, participants: state.mode.participants } : null,
    realmName: reg.realms[p.realm]?.name ?? p.realm,
    career: C ? { title: C.title, position: C.position, history: C.history, branches: C.branches, firstRung: C.firstRung } : null,
    arc: { label: compassLabel(p.arc), compass: p.arc.compass, moments: p.arc.moments.slice(-6).map((m) => m.replace(/^\[[^\]]*\]\s*/, "")) },
    location: { path: p.location, name: locName, text: locText.split("\n## ")[0].trim() },
    threads: state.sim.threads.filter((t) => t.known).map((t) => ({ title: t.title, kind: t.kind, status: t.status, last: t.beats.at(-1)?.replace(/^\[[^\]]*\]\s*/, "") ?? t.next })),
    codex: lines(world.read("codex.md")).slice(-40),
    journal: lines(world.read("journal.md"))
      .filter((l) => !l.includes("[ledger]"))
      .slice(-30),
  };
}

function listSaves() {
  if (!fs.existsSync(SAVES)) return [];
  return fs
    .readdirSync(SAVES, { withFileTypes: true })
    .filter((d) => d.isDirectory() && hasSave(path.join(SAVES, d.name)))
    .map((d) => {
      const g = openGame(path.join(SAVES, d.name));
      const r = { slot: d.name, name: g.state.player.name || "(unnamed)", clock: clockString(g.state.clock), turn: g.state.turn };
      g.world.close();
      return r;
    })
    .filter((s) => s.slot !== "e2e" && s.slot !== "lifepaths");
}

async function readBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 64_000) throw new Error("body too large");
  }
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

function json(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

const ROLL_RE = /check (\w+) dc(\d+): d20=(\d+) total=(-?\d+) -> (SUCCESS|FAIL)/g;

async function runTurn(res: http.ServerResponse, input: string, system: boolean) {
  if (!game) return json(res, 400, { error: "no game open" });
  if (busy) return json(res, 409, { error: "a turn is already running" });
  busy = true;
  res.writeHead(200, { "content-type": "application/x-ndjson", "cache-control": "no-store", "x-accel-buffering": "no" });
  const send = (ev: Record<string, unknown>) => res.write(JSON.stringify(ev) + "\n");
  const rolls: string[] = [];
  let text = "";
  try {
    if (!system) pushTranscript({ role: "player", text: input, at: clockString(game.state.clock) });
    await game.dm.turn(
      input,
      {
        onText: (d) => {
          text += d;
          send({ type: "text", d });
        },
        onCode: (_code, ok, out) => {
          for (const m of out.matchAll(ROLL_RE)) {
            const roll = { stat: m[1], total: Number(m[4]), dc: Number(m[2]), ok: m[5] === "SUCCESS", die: Number(m[3]) };
            rolls.push(`${roll.stat} ${roll.total} vs ${roll.dc} ${roll.ok ? "✓" : "✗"}`);
            send({ type: "roll", ...roll });
          }
          send({ type: "work", ok });
        },
      },
      { system },
    );
    pushTranscript({ role: "dm", text: text.trim(), rolls, at: clockString(game.state.clock) });
    game.save();
    send({ type: "done", state: snapshot() });
    // The ledger audit runs in the background; push a refreshed state when it lands.
    game.dm
      .flush()
      .then(() => {
        game?.save();
      })
      .catch(() => {});
  } catch (err) {
    let msg = err instanceof Error ? err.message : String(err);
    if (err instanceof Anthropic.AuthenticationError) msg = `Credentials rejected by ${PROVIDER}. Set OPENROUTER_API_KEY or ANTHROPIC_API_KEY.`;
    else if (err instanceof Anthropic.APIError && err.status === 402) msg = "The API key is out of credits (402). Top it up, or run with DM_MOCK=1 to try the UI offline.";
    else if (err instanceof Anthropic.RateLimitError) msg = "Rate limited. Wait a moment and try again.";
    else if (/authentication method/i.test(msg)) msg = "No API credentials. Set OPENROUTER_API_KEY (or ANTHROPIC_API_KEY), or run with DM_MOCK=1 to try the UI offline.";
    if (text.trim()) pushTranscript({ role: "dm", text: text.trim(), rolls });
    pushTranscript({ role: "system", text: msg });
    game.save();
    send({ type: "error", message: msg, state: snapshot() });
  } finally {
    busy = false;
    res.end();
  }
}

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png" };

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
    if (url.pathname === "/api/saves" && req.method === "GET") return json(res, 200, { saves: listSaves(), current: game?.slot ?? null });
    if (url.pathname === "/api/state" && req.method === "GET") return json(res, 200, { state: snapshot(), transcript: transcript() });
    if (url.pathname === "/api/open" && req.method === "POST") {
      if (busy) return json(res, 409, { error: "a turn is running" });
      const b = await readBody(req);
      openSlot(String(b.slot ?? "default"), Boolean(b.fresh));
      return json(res, 200, { state: snapshot(), transcript: transcript(), needsOpening: game!.state.turn === 0 && transcript().length === 0 });
    }
    if (url.pathname === "/api/turn" && req.method === "POST") {
      const b = await readBody(req);
      if (b.opening) return runTurn(res, OPENING, true);
      const text = String(b.text ?? "").trim().slice(0, 2000);
      if (!text) return json(res, 400, { error: "empty action" });
      return runTurn(res, text, false);
    }
    // static
    const file = path.normalize(path.join(WEB, url.pathname === "/" ? "index.html" : url.pathname));
    if (!file.startsWith(WEB) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return json(res, 404, { error: "not found" });
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-cache" });
    fs.createReadStream(file).pipe(res);
  } catch (err) {
    if (!res.headersSent) json(res, 500, { error: err instanceof Error ? err.message : String(err) });
  }
});

const shutdown = async () => {
  if (game) {
    await game.dm.flush().catch(() => {});
    game.save();
    game.world.close();
  }
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

server.listen(PORT, HOST, () => {
  console.log(`SALTGRAVE web UI → http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${PORT}  (DM: ${MOCK ? "offline mock" : `${MODEL} via ${PROVIDER}`})`);
});
