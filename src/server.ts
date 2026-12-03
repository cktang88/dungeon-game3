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
import { ROOT, openGame, peekSave, type Game } from "./game.js";
import { mockClient } from "./mock.js";
import { publicText } from "./public.js";
import { referee } from "./referee.js";
import { clockString, compassLabel, dayPhase, nextTierMin, tierOf } from "./state.js";

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? "127.0.0.1";
const MOCK = process.env.DM_MOCK === "1";
const WEB = path.join(ROOT, "web");
const SAVES = path.join(ROOT, "saves");

const OPENING =
  "New game. Open with a short cold open: night, a quiet Halden-Ito recovery room on Kettle Street, the city's night sounds through the wall (wind between half-empty towers, a delivery drone, a kitchen's last pans), a gentle clinic Mind-voice, the feeling of 72 hours missing. Make it feel like 2100, not cyberpunk. Then, in character (the clinic voice or the player's own familiar waking up), ask who the player is.";

interface Entry {
  role: "player" | "dm" | "system";
  text: string;
  rolls?: string[];
  at?: string;
}

let game: (Game & { slot: string; dm: DungeonMaster }) | null = null;
let busy = false;
let ledgerPending = 0; // background ledger/career passes still running (the HUD polls until 0)

const RESERVED = new Set(["e2e", "lifepaths", "lifepaths-round1", "lifepaths-round2", "lifepaths-round3"]);
class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
/** Slot names are validated, never rewritten (rewriting made different names collide). */
function checkSlot(raw: unknown): string {
  const slot = typeof raw === "string" ? raw : "";
  if (!/^[\w-]{1,48}$/.test(slot)) throw new HttpError(400, "slot names use letters, digits, - and _ (max 48)");
  if (RESERVED.has(slot)) throw new HttpError(400, `"${slot}" is reserved for test runs`);
  return slot;
}
const slotDir = (slot: string) => path.join(SAVES, slot);

async function openSlot(slot: string, fresh: boolean) {
  if (game) {
    const old = game;
    game = null;
    // finish the old game's background ledger/career work before closing its database
    await old.dm.flush(10_000).catch(() => {});
    old.save();
    old.world.close();
  }
  const g = openGame(slotDir(slot), fresh);
  const dm = MOCK ? new DungeonMaster(g.world, g.state, mockClient(), async () => null, null, false) : new DungeonMaster(g.world, g.state, undefined, referee);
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
  const locText = publicText(locDoc).replace(/^#\s+.+\n?/, "").trim();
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
    location: { path: p.location, name: locName, text: locText },
    // only what the player has actually lived: never the DM's "next" notes, never dormant threads
    threads: state.sim.threads
      .filter((t) => t.known && t.status !== "dormant" && (t.beats.length || t.kind === "path"))
      .map((t) => ({ title: t.title, kind: t.kind, status: t.status, last: t.beats.at(-1)?.replace(/^\[[^\]]*\]\s*/, "") ?? "" })),
    codex: lines(world.read("codex.md")).slice(-40),
    journal: lines(world.read("journal.md"))
      .filter((l) => !l.includes("[ledger]"))
      .slice(-30),
  };
}

function listSaves() {
  if (!fs.existsSync(SAVES)) return [];
  const out: Array<{ slot: string; name: string; clock: string; turn: number }> = [];
  for (const d of fs.readdirSync(SAVES, { withFileTypes: true })) {
    if (!d.isDirectory() || RESERVED.has(d.name) || !/^[\w-]{1,48}$/.test(d.name)) continue;
    // the open game is read from memory; others are peeked read-only (no locks, no writes)
    if (game && d.name === game.slot) {
      out.push({ slot: d.name, name: game.state.player.name || "(unnamed)", clock: clockString(game.state.clock), turn: game.state.turn });
      continue;
    }
    const info = peekSave(path.join(SAVES, d.name));
    if (!info) continue;
    out.push({ slot: d.name, name: info.corrupt ? "(damaged save)" : info.name || "(unnamed)", clock: info.clock ? clockString(info.clock) : "?", turn: info.turn });
  }
  return out;
}

async function readBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 64_000) throw new HttpError(413, "body too large");
  }
  if (!raw) return {};
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    throw new HttpError(400, "body must be JSON");
  }
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new HttpError(400, "body must be a JSON object");
  return v as Record<string, unknown>;
}

/**
 * Local single-player server: only this page may drive it. Cross-site form
 * posts (which can't set application/json) and foreign origins/hosts are
 * refused, so another website can't wipe saves or spend API credits.
 */
function sameOrigin(req: http.IncomingMessage): boolean {
  const allowed = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`, `[::1]:${PORT}`, ...(process.env.ALLOW_HOST ? [process.env.ALLOW_HOST] : [])]);
  if (!allowed.has(String(req.headers.host ?? ""))) return false;
  const origin = req.headers.origin;
  if (origin && !allowed.has(origin.replace(/^https?:\/\//, ""))) return false;
  if (req.method === "POST" && !String(req.headers["content-type"] ?? "").startsWith("application/json")) return false;
  return true;
}

function json(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

const ROLL_RE = /check (\w+) dc(\d+): d20=(\d+) total=(-?\d+) -> (SUCCESS|FAIL)/g;

async function runTurn(res: http.ServerResponse, input: string, system: boolean) {
  const g = game;
  if (!g) return json(res, 400, { error: "no game open" });
  busy = true;
  res.writeHead(200, { "content-type": "application/x-ndjson", "cache-control": "no-store", "x-accel-buffering": "no" });
  // If the browser goes away, stop streaming (the turn still finishes and is saved).
  const send = (ev: Record<string, unknown>) => {
    if (!res.destroyed && res.writable) res.write(JSON.stringify(ev) + "\n");
  };
  const rolls: string[] = [];
  let text = "";
  try {
    const narration = await g.dm.turn(
      input,
      {
        onText: (d) => {
          text += d;
          send({ type: "text", d });
        },
        onReset: () => {
          text = "";
          send({ type: "reset" });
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
    // Only a completed turn enters the transcript (a failed turn is rolled back entirely).
    if (!system) pushTranscript({ role: "player", text: input, at: clockString(g.state.clock) });
    pushTranscript({ role: "dm", text: narration || text.trim(), rolls, at: clockString(g.state.clock) });
    g.save();
    send({ type: "done", state: snapshot() });
    // Background ledger/career work: save THIS game when it lands (not whichever is open by then).
    ledgerPending++;
    g.dm
      .flush()
      .then(() => {
        if (game === g) g.save();
      })
      .catch(() => {})
      .finally(() => ledgerPending--);
  } catch (err) {
    let msg = err instanceof Error ? err.message : String(err);
    if (err instanceof Anthropic.AuthenticationError) msg = `Credentials rejected by ${PROVIDER}. Set OPENROUTER_API_KEY or ANTHROPIC_API_KEY.`;
    else if (err instanceof Anthropic.APIError && err.status === 402) msg = "The API key is out of credits (402). Top it up, or run with DM_MOCK=1 to try the UI offline.";
    else if (err instanceof Anthropic.RateLimitError) msg = "Rate limited. Wait a moment and try again.";
    else if (/authentication method/i.test(msg)) msg = "No API credentials. Set OPENROUTER_API_KEY (or ANTHROPIC_API_KEY), or run with DM_MOCK=1 to try the UI offline.";
    pushTranscript({ role: "system", text: `${msg} (Nothing from that turn was applied; try again.)` });
    g.save();
    send({ type: "error", message: msg, unsent: input, state: snapshot() });
  } finally {
    busy = false;
    res.end();
  }
}

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png" };

function safeDecode(p: string): string {
  try {
    return decodeURIComponent(p);
  } catch {
    throw new HttpError(400, "bad path");
  }
}

const server = http.createServer(async (req, res) => {
  try {
    if (!sameOrigin(req)) return json(res, 403, { error: "forbidden: this local game server only accepts requests from its own page" });
    const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
    if (url.pathname === "/api/saves" && req.method === "GET") return json(res, 200, { saves: listSaves(), current: game?.slot ?? null });
    if (url.pathname === "/api/state" && req.method === "GET") return json(res, 200, { state: snapshot(), transcript: transcript(), busy, ledger: ledgerPending > 0 });
    if (url.pathname === "/api/open" && req.method === "POST") {
      const b = await readBody(req); // read the body FIRST, then check busy (no race with a starting turn)
      const slot = checkSlot(b.slot);
      if (busy) return json(res, 409, { error: "a turn is running" });
      busy = true;
      try {
        await openSlot(slot, b.fresh === true);
      } finally {
        busy = false;
      }
      return json(res, 200, { state: snapshot(), transcript: transcript(), needsOpening: game!.state.turn === 0 && transcript().length === 0 });
    }
    if (url.pathname === "/api/turn" && req.method === "POST") {
      const b = await readBody(req);
      if (busy) return json(res, 409, { error: "a turn is already running" });
      if (!game) return json(res, 400, { error: "no game open" });
      // A turn is bound to the save the page is showing (another tab may have opened a different one).
      if (b.slot !== undefined && b.slot !== game.slot) return json(res, 409, { error: `another save is open now (${game.slot}); reload the page` });
      if (b.opening === true) return runTurn(res, OPENING, true);
      if (typeof b.text !== "string") return json(res, 400, { error: "text must be a string" });
      const text = b.text.trim().slice(0, 2000);
      if (!text) return json(res, 400, { error: "empty action" });
      return runTurn(res, text, false);
    }
    // static
    const file = path.normalize(path.join(WEB, url.pathname === "/" ? "index.html" : safeDecode(url.pathname)));
    if (!file.startsWith(WEB + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return json(res, 404, { error: "not found" });
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-cache" });
    fs.createReadStream(file).pipe(res);
  } catch (err) {
    if (!res.headersSent) json(res, err instanceof HttpError ? err.status : 500, { error: err instanceof Error ? err.message : String(err) });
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
