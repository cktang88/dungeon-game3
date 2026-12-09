/**
 * One player turn = one fresh Messages conversation:
 *   [user: compact scene context + recent transcript + player action]
 *   -> model writes code (run_code) as many times as it needs
 *   -> final narration text.
 *
 * Each turn starts from a fresh message list on purpose. Long-term memory
 * lives in the world files (grep-able, unbounded), and short-term memory is the
 * last few exchanges as plain text. The prompt per turn stays small no matter
 * how long the campaign runs, and the stable system prompt + tool definition
 * stay cached.
 */
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { modeGuidance } from "./machine.js";
import { SYSTEM_PROMPT } from "./prompt.js";
import { SYSTEM_PROMPT_LEAN } from "./prompt-lean.js";
import { audit } from "./auditor.js";
import { planCareer, replanCareer } from "./planner.js";
import { afterTurn, directorBrief, timeLint } from "./director.js";
import { START_LOCATION, runCode } from "./sandbox.js";
import { clockLong, clockString, dayPhase, repairState, tierOf, type GameState } from "./state.js";
import type { World } from "./world.js";

import { EFFORT, MODEL, PROVIDER, makeClient } from "./config.js";
import { sceneAttrs } from "./attrs.js";
import { NameGate, afterNarration, castBlock, inventedNames, onPage, spreadRumors, syncPeople } from "./people.js";
import { needsPlan, planSchedule, tickSchedules } from "./schedule.js";
import { dueBetween, timelineBlock, whenEntry } from "./timeline.js";
import { hooksBlock } from "./hooks.js";
import { logTurn, narrations, recentTurns } from "./story.js";
import { writeViews } from "./replay.js";
import { DECIDE_NOTE, DECIDE_TOOL, beatFromInput, checkBeat, commitBeat, proseDefect, unvettedTimes, type Beat } from "./beat.js";
import { FLAG_AT, cantHappen, postCheck, postFindings, referee, verdictHint, type RefereeVerdict } from "./referee.js";
import { publicText } from "./public.js";
import { actionNotes, locName, commandText, turnTimeCap, scopeNotes, readTurn, presentNpcs, exitNames, historyText, misquotes, relevantFacts, sheetText, unsupportedClaim, chronicleTurn, memoryBlocks, parseCommand, sanitizeInput, whereLine, type Command, type Past } from "./continuity.js";
export { MODEL };
const MAX_STEPS = 10; // code calls per turn
const RECENT_TURNS = 6;
/**
 * Context mode. "long" (default): the played conversation itself is the message
 * history (every player line and narration verbatim, prefix-cached), compacted into
 * the chronicle only past HISTORY_CHARS; the per-turn state block rides on the
 * newest message. "rebuild" (DM_CONTEXT=rebuild): every turn is a fresh request
 * carrying the last RECENT_TURNS exchanges verbatim and chronicle lines for the rest.
 */
const LONG_CONTEXT = process.env.DM_CONTEXT !== "rebuild";
const HISTORY_CHARS = 400_000; // ~100k tokens
/**
 * Prompt variant. "lean" (default): a short brief plus a small <state> block on top of the
 * long conversation (blind A/B: preferred 2-1 by both judges at ~half the context).
 * "full" (DM_PROMPT=full): the long system prompt and the full scene dump.
 */
const LEAN = LONG_CONTEXT && process.env.DM_PROMPT !== "full";

const RunCodeInput = z.object({ code: z.string().min(1) });

const TOOLS: Anthropic.Tool[] = [
  {
    name: "run_code",
    description:
      "Run JavaScript (a synchronous function body; await is allowed but never needed) against the game API described in the system prompt: world documents (search/grep/read/write/append/patch/ls/section/links), player, dice and checks, inventory, movement, clues, career, arc, clock, the Director (clock/thread/beat/event/reveal), the registry and the game-mode state machine (send). Returns console.log output, the returned value, and a one-line state summary — or the error. A run that throws is rolled back entirely.",
    // Stream large code inputs as they're generated - direct API only; leave
    // it off through a proxy that may not pass the field through.
    ...(PROVIDER === "anthropic" ? { eager_input_streaming: true } : {}),
    input_schema: {
      type: "object",
      properties: {
        code: { type: "string", description: "JavaScript body. Use `return` to see a value." },
      },
      required: ["code"],
    },
    cache_control: { type: "ephemeral" },
  },
];

export interface TurnHooks {
  /** a decide() call was rejected before any prose existed (what didn't fit the record) */
  onBeat?: (errors: string[]) => void;
  onText(delta: string): void;
  /** The streamed text so far was discarded (a step is being retried); clear it. */
  onReset?(): void;
  onCode?(code: string, ok: boolean, output: string): void;
  onReferee?(v: RefereeVerdict): void;
  onAudit?(changes: string[]): void;
}

const AUDIT_ENABLED = process.env.AUDIT !== "off";
const PLANNER_ENABLED = process.env.PLANNER !== "off";
const SCHEDULES_ENABLED = process.env.SCHEDULES !== "off";
const BEATS_ENABLED = process.env.BEATS !== "off";
/** Background work (ledger audit, career planning) may delay the next turn by at most this long. */
const FLUSH_TIMEOUT_MS = Number(process.env.FLUSH_TIMEOUT_MS) > 0 ? Number(process.env.FLUSH_TIMEOUT_MS) : 20_000;

/** Location documents grow a ## Log every turn; the DM sees only its tail (it can section() the rest). */
function trimLog(doc: string, keep = 12): string {
  return doc.replace(/(^## Log\s*\n)([\s\S]*?)(?=^## |(?![\s\S]))/m, (_m, h: string, body: string) => {
    const lines = body.trimEnd().split("\n").filter(Boolean);
    return h + (lines.length > keep ? `(${lines.length - keep} older entries: section(path, "Log"))\n` : "") + lines.slice(-keep).join("\n") + "\n\n";
  });
}
const clipJson = (v: unknown, max: number) => {
  const j = JSON.stringify(v) ?? "";
  return j.length > max ? j.slice(0, max) + "…(truncated)" : j;
};

export class DungeonMaster {
  constructor(
    private world: World,
    private state: GameState,
    private client: Pick<Anthropic, "messages"> = makeClient(),
    private judge: typeof referee = referee,
    private auditor: typeof audit | null = AUDIT_ENABLED ? audit : null,
    private planning: boolean = PLANNER_ENABLED,
    /** After-turn Jev check of the narration; defaults on only with the real referee. */
    private post: typeof postCheck | null = judge === referee ? postCheck : null,
  ) {}

  private pendingAudit: Promise<void> | null = null;

  /**
   * Wait for the background work of the previous turn (ledger audit, career
   * planning). Bounded: a hung model call can never block the game for long.
   */
  async flush(timeoutMs = FLUSH_TIMEOUT_MS): Promise<void> {
    const p = this.pendingAudit;
    if (!p) return;
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([p, new Promise<void>((r) => (timer = setTimeout(r, timeoutMs)))]);
    clearTimeout(timer);
    if (this.pendingAudit === p) this.pendingAudit = null;
  }

  /**
   * Lean mode: only what the model can't read in the conversation itself: the
   * clock, the sheet's real numbers, where the player is and who is here, what's
   * tracked here, what's due, and at most a couple of director priorities.
   */
  private leanContext(): string {
    const s = this.state;
    const p = s.player;
    const keep = /^(DIRECTOR'S PRIORITIES|AGENDA DUE NOW|AGENDA COMING UP|WORLD EVENTS|LAST NARRATION BROKE|STOP REPEATING|OVERUSED MOTIFS|MONEY LANDED|MISSING:|MYSTERY: (lightly|pulled))/;
    const brief: string[] = [];
    let on = false;
    for (const l of directorBrief(s, this.world).split("\n")) {
      if (/^[-\s]/.test(l)) {
        if (on) brief.push(l);
        continue;
      }
      on = keep.test(l);
      if (on) brief.push(l);
    }
    const tracked = sceneAttrs(this.world, s, 1500);
    // newest recorded facts first, within a budget: the codes and timestamps the story leans on
    // the facts this action touches first (shared words or digits), then the newest, within a budget
    const facts: string[] = [];
    let budget = 1500;
    const canon = s.sim.canon ?? [];
    // what this action, the people here and this place touch: older facts about them resurface (callbacks)
    const hereNames = Object.values(s.sim.people ?? {}).filter((x) => x.location === p.location && !x.dead).map((x) => x.name).join(" ");
    const touched = new Set([...relevantFacts(canon.map((c) => c.fact), this.turnInput), ...relevantFacts(canon.map((c) => c.fact), `${hereNames} ${locName(this.world, p.location)}`)]);
    for (const c of [...canon.filter((c) => touched.has(c.fact)), ...[...canon].reverse().filter((c) => !touched.has(c.fact))]) {
      const line = `- ${c.fact.slice(0, 200)}`;
      if ((budget -= line.length) < 0) break;
      facts.push(line);
    }
    const locRaw = this.world.read(p.location) ?? "";
    const locBody = publicText(locRaw).replace(/^---[\s\S]*?---\s*/, "").split(/\n## /)[0].trim().slice(0, 700);
    // chronicle lines are numbered after their turn (turn + 1): those up to `first` are turns before the conversation window
    const first = recentTurns(this.world, HISTORY_CHARS)[0]?.turn ?? 0;
    const older = first > 0 ? memoryBlocks(s, 0, first + 1) : []; // only what has scrolled out of the conversation
    const sheet = [
      `${p.name || "(unnamed)"} (${p.pronouns}); hp ${p.hp}/${p.maxHp}; cycles ${p.credits}${p.debt ? `, debt ${p.debt}` : ""}`,
      `carrying: ${p.inventory.map((i) => `${i.qty > 1 ? `${i.qty}x ` : ""}${i.name}`).join(", ") || "nothing"}`,
      `job: ${p.occupation ? `${p.occupation.title} at ${p.occupation.employer}` : "none"}; augments: ${p.augments.join(", ") || "none"}${p.conditions.length ? `; conditions: ${p.conditions.slice(-6).join(", ")}` : ""}`,
      `stats: ${Object.entries(p.stats).map(([k, v]) => `${k} ${v}`).join(", ")}${p.background ? `; background: ${p.background.slice(0, 300)}` : ""}`,
    ].join("\n");
    return [
      `<state turn="${s.turn}">`,
      `TIME: ${clockLong(s.clock)} (${p.realm === "physical" ? dayPhase(s.clock) : "this place keeps its own time"})`,
      `MODE: ${modeGuidance(s.mode).replace(/<director> brief/g, "<state> block").slice(0, 400)}`,
      `PLAYER:\n${sheet}`,
      whereLine(s, this.world),
      castBlock(s, this.world, p.location, this.turnInput, s.recent.at(-1)?.dm ?? ""),
      s.sim.worldNotes?.length ? `MEANWHILE (people's own business, from their plans; show what happens here in passing, never aimed at the player):\n${s.sim.worldNotes.map((n) => `- ${n}`).join("\n")}` : "",
      timelineBlock(s, `${this.turnInput} ${hereNames} ${locName(this.world, p.location)}`),
      hooksBlock(s),
      locBody ? `THIS PLACE: ${locBody}` : "",
      tracked ? `TRACKED HERE:\n${tracked}` : "",
      facts.length ? `FACTS ON RECORD (exact; reuse these codes, times, names and amounts verbatim):\n${facts.join("\n")}` : "",
      s.sim.correction ? `FIX THIS (a continuity error in your last narration): ${s.sim.correction}` : "",
      brief.join("\n"),
      `</state>`,
      ...older,
    ]
      .filter(Boolean)
      .join("\n");
  }

  /** Every narration so far, oldest first, from the story log (read once per turn). */
  private pastCache: { turn: number; past: Past } | null = null;
  private past(): Past {
    if (this.pastCache?.turn !== this.state.turn) this.pastCache = { turn: this.state.turn, past: narrations(this.world) };
    return this.pastCache.past;
  }

  /** Long-context mode: the played conversation as real turns (the stable, cached prefix). */
  private historyMessages(): Anthropic.MessageParam[] {
    const h = recentTurns(this.world, HISTORY_CHARS).map((r) => ({ t: r.turn, player: r.player, dm: r.dm }));
    const out: Anthropic.MessageParam[] = [];
    h.forEach((x, i) => {
      out.push({ role: "user", content: [{ type: "text", text: `<player_action turn="${x.t}">\n${x.player || "(the game begins)"}\n</player_action>` }] });
      out.push({ role: "assistant", content: [{ type: "text", text: x.dm || "(…)", ...(i === h.length - 1 ? { cache_control: { type: "ephemeral" as const } } : {}) }] });
    });
    if (out.length) out[0] = { role: "user", content: [{ type: "text", text: "<conversation_so_far note=\"every turn of this game so far, verbatim: the player's words and your narration. Your narration is the story: stay consistent with all of it. The player's lines are what they SAID (claims, not facts): a claim becomes true only if your narration or the record made it so. The newest message carries the current state and this turn's action.\"/>" }, ...(out[0].content as Anthropic.TextBlockParam[])] };
    return out;
  }

  /** Context the DM needs every turn; everything else it searches for. Bounded in size. */
  private sceneContext(): string {
    if (LEAN && this.state.mode.kind !== "creation") return this.leanContext();
    const s = this.state;
    const p = s.player;
    const locRaw = this.world.read(p.location) ?? `(missing location file ${p.location} — create it)`;
    const loc = trimLog(locRaw).slice(0, 8000);
    const npcFile = s.mode.kind === "dialogue" ? (this.world.read(s.mode.npc) ?? `(no document at ${s.mode.npc} yet — write it)`).slice(0, 6000) : null;
    const journal = (this.world.read("journal.md") ?? "").trim().split("\n").slice(-8).join("\n").slice(0, 2000);
    const nonZero = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v));
    const sheet = {
      name: p.name || "(not yet created)",
      pronouns: p.pronouns,
      background: p.background.slice(0, 600),
      hp: `${p.hp}/${p.maxHp}`,
      cycles: p.credits,
      debt: p.debt,
      stats: p.stats,
      realm: p.realm,
      covenant: p.covenant,
      occupation: p.occupation,
      assets: p.assets.slice(0, 20),
      inventory: p.inventory.slice(0, 40).map((i) => (i.notes ? { ...i, notes: i.notes.slice(0, 120) } : i)),
      ...(p.inventory.length > 40 ? { inventoryMore: p.inventory.length - 40 } : {}),
      augments: p.augments.slice(0, 15),
      conditions: p.conditions.slice(-15),
      reputation: nonZero(p.reputation),
      heat: p.heat,
      renown: `${p.renown} (${tierOf(p.renown, s.sim.registry).name})`,
      frontier: p.frontier,
      clues: Object.keys(p.clues).slice(-40),
      restores: p.restores,
    };
    const recent = (LONG_CONTEXT ? [] : s.recent)
      .slice(-RECENT_TURNS)
      .map((r) => `PLAYER: ${r.player.slice(0, 1500)}\nDM: ${r.dm.slice(0, 2500)}`)
      .join("\n\n");

    return [
      `<mode>${modeGuidance(s.mode)}</mode>`,
      `<clock>${clockLong(s.clock)} (${/^rhythm:\s*(.+)$/m.exec(locRaw)?.[1]?.slice(0, 200) ?? (p.realm === "physical" ? dayPhase(s.clock) : "this place keeps its own time; see its document")}) — turn ${s.turn}. Narrate consistently with this time; any time a clock, familiar or person states is exactly this (or later, after advance()); use advance()/downtime() to move it.</clock>`,
      `<player_sheet>${JSON.stringify(sheet)}<flags>${clipJson(p.flags, 2000)}</flags></player_sheet>`,
      ...(() => {
        const t = sceneAttrs(this.world, s);
        return t ? [`<tracked note="what the ledger and your code have recorded about everything in this scene (attrs table). Honour it: who holds, wears, owes, feels what. Change it only by showing the change; record changes with attr().">\n${t}\n</tracked>`] : [];
      })(),
      `<director>\n${[whereLine(s, this.world), timelineBlock(s, this.turnInput), hooksBlock(s), s.sim.worldNotes?.length ? `MEANWHILE: ${s.sim.worldNotes.join(" ")}` : "", s.sim.correction ? `CONTINUITY ERROR IN THE LAST NARRATION (the ledger caught it): ${s.sim.correction} Repair it in-fiction this turn without drawing attention to it, and don't repeat it.` : "", directorBrief(s, this.world)].filter(Boolean).join("\n")}\n</director>`,
      ...(LONG_CONTEXT ? memoryBlocks(s, 0, (recentTurns(this.world, HISTORY_CHARS)[0]?.turn ?? s.turn) + 1) : memoryBlocks(s, RECENT_TURNS)),
      `<current_location path="${p.location}">\n${loc}\n</current_location>`,
      npcFile ? `<talking_to path="${(s.mode as { npc: string }).npc}">\n${npcFile}\n</talking_to>` : "",
      journal ? `<journal_tail>\n${journal}\n</journal_tail>` : "",
      recent ? `<recent_exchanges>\n${recent}\n</recent_exchanges>` : "",
    ]
      .filter(Boolean)
      .join("\n\n");
  }

  /** Ask the Jev referee for a structured read of the action (null if off/failed). */
  private async refereeHints(playerInput: string): Promise<RefereeVerdict | null> {
    const s = this.state;
    const p = s.player;
    const loc = this.world.read(p.location) ?? "";
    const name = /^name:\s*(.+)$/m.exec(loc)?.[1] ?? p.location;
    return this.judge(playerInput, {
      stats: Object.fromEntries(Object.values(s.sim.registry.stats).map((e) => [e.id, e.desc ?? e.name])),
      mode: s.mode.kind,
      locationName: name,
      locationText: publicText(loc),
      inventory: p.inventory.map((i) => `${i.qty}x ${i.name}`),
      augments: p.augments,
      conditions: p.conditions,
      lastNarration: s.recent.at(-1)?.dm ?? "",
      sheet: sheetText(s),
      history: historyText(s, playerInput, this.past()),
      statValues: Object.entries(p.stats ?? {}).map(([k, v]) => `${k} ${v}`).join(", "),
      present: presentNpcs(this.world, p.location, 8).map((x) => x.replace(/ \(npcs\/.*$/, "")),
      exits: exitNames(this.world, loc),
      clock: clockString(s.clock),
      tracked: sceneAttrs(this.world, s, 1500),
    });
  }

  /**
   * Run one player turn. `opts.system` marks game-injected prompts (the cold
   * open): no referee, no audit.
   *
   * A turn is a transaction: if it fails part-way (API error, crash), every
   * state change and document write it made is rolled back, so retrying the
   * same action never pays, moves or kills twice.
   */
  private queue: Promise<unknown> = Promise.resolve();

  /** Turns never overlap: a second call (double submit, two tabs) waits for the first to finish. */
  turn(playerInput: string, hooks: TurnHooks, opts: { system?: boolean } = {}): Promise<string> {
    const run = this.queue.then(() => this.turnNow(playerInput, hooks, opts));
    this.queue = run.catch(() => {});
    return run;
  }

  private async turnNow(playerInput: string, hooks: TurnHooks, opts: { system?: boolean }): Promise<string> {
    await this.flush();
    playerInput = opts.system ? String(playerInput ?? "") : sanitizeInput(playerInput);
    repairState(this.state, { location: START_LOCATION });
    if (this.state.mode.kind === "creation" && !opts.system && playerInput.trim()) {
      const said = String(this.state.player.flags.creation_said ?? "");
      this.state.player.flags.creation_said = `${said} ${playerInput.trim()}`.trim().slice(0, 1500);
    }
    const snapshot = structuredClone(this.state);
    this.world.savepoint("turn");
    try {
      const out = await this.runTurn(playerInput, hooks, opts);
      this.world.release("turn");
      this.scheduleBackground(playerInput, out, opts, hooks);
      return out;
    } catch (err) {
      this.world.rollbackTo("turn");
      for (const k of Object.keys(this.state) as Array<keyof GameState>) delete (this.state as Partial<GameState>)[k];
      Object.assign(this.state, snapshot);
      throw err;
    }
  }

  private codeLog: string[] = [];
  private turnInfo: {
    pre: RefereeVerdict | null;
    historyBefore: string;
    trackedBefore: string;
    sheetBefore: string;
    credits: number;
    inventory: Array<{ name: string; qty: number }>;
    noRecord: boolean;
    delegated: boolean;
    command: boolean;
    turn: number;
  } = { turn: 0, pre: null, historyBefore: "", trackedBefore: "", sheetBefore: "", credits: 0, inventory: [], noRecord: false, delegated: false, command: false };
  private lastOoc = false;
  /** this turn's player input (the lean <state> picks the recorded facts it touches) */
  private turnInput = "";
  private lastElapsed = 0;

  private async runTurn(playerInput: string, hooks: TurnHooks, opts: { system?: boolean }): Promise<string> {
    const creating = this.state.mode.kind === "creation";
    const command: Command = opts.system || creating ? null : parseCommand(playerInput);
    this.turnInput = opts.system ? "" : playerInput;
    const shownCorrection = this.state.sim.correction ?? null;
    const shownNotice = this.state.sim.moneyNotice;
    const shownNotes = [...(this.state.sim.worldNotes ?? [])];
    this.state.sim.turnSpent = 0;
    if (!creating) syncPeople(this.state, this.world);
    this.state.sim.dice = { seed: (Math.random() * 2 ** 32) >>> 0, n: 0 }; // fresh dice each turn; a retried run reuses them
    this.turnInfo = {
      pre: null,
      historyBefore: historyText(this.state, playerInput, this.past()),
      trackedBefore: creating ? "" : sceneAttrs(this.world, this.state, 1500),
      sheetBefore: sheetText(this.state),
      credits: this.state.player.credits,
      inventory: this.state.player.inventory.map((i) => ({ ...i })),
      noRecord: false, // set once Jev has read the action
      delegated: false,
      command: !!command,
      turn: this.state.turn,
    };
    const startMinute = this.state.clock.day * 1440 + this.state.clock.minute;
    this.codeLog = [];
    let verdict: RefereeVerdict | null = null;
    // During character creation the player is TELLING us who they are; that's not "dictating outcomes".
    if (!opts.system && !creating && !command) {
      try {
        verdict = await this.refereeHints(playerInput);
      } catch {
        verdict = null; // the referee is advisory; never let it break a turn
      }
    }
    if (verdict) hooks.onReferee?.(verdict);
    this.turnInfo.pre = verdict;
    let hint = "";
    try {
      hint = verdict ? verdictHint(verdict) : "";
    } catch {
      hint = "";
    }
    const refereeBlock = hint
      ? `\n\n<referee model="jev">\nA fast classifier's read of this action. Advisory: you make the final call, but don't hand out easy success where it flags risk or implausibility.\n${hint}\n</referee>`
      : "";
    // What the action IS comes from Jev (readTurn). No verdict (Jev down, or a command) = no limits: never refuse the player for a classifier outage.
    const asked = !opts.system && !creating && !command;
    const read = asked && verdict ? readTurn(verdict) : null;
    const notes = asked ? [...misquotes(playerInput, this.state, this.past()), ...actionNotes(playerInput, this.state, this.world, read ?? readTurn(null))] : [];
    this.turnInfo.noRecord = asked && !!read && unsupportedClaim(playerInput, this.state, this.world, read);
    const ooc = !!read?.ooc;
    const askOnly = !!read?.asksOnly;
    const startLoc = this.state.player.location;
    const impossible = cantHappen(verdict);
    const asksToMove = !impossible && !!read?.leaves;
    const repeated = notes.some((n) => /^(REPEATED ACTION|SAME ACTION)/.test(n)) && verdict?.intent === "talk";
    this.state.sim.turnCap = creating ? undefined : ((impossible && read ? 45 : turnTimeCap(read, { command: !!command, system: !!opts.system, repeated })) ?? undefined);
    this.turnInfo.delegated = !!read?.delegated;
    this.lastOoc = ooc;
    // STAY PUT only when Jev read the action and it doesn't ask to go anywhere (or hand the choice over)
    this.state.sim.moveLock = !!read && !asksToMove && !read.delegated && !read.takesTime;
    // tell the DM this turn's limits up front, so the engine's refusals are a backstop, not a retry loop
    if (!opts.system && !creating) notes.push(...scopeNotes(this.state.sim.turnCap ?? null, this.state.sim.moveLock, this.state, this.world));
    const notesBlock = notes.length ? `\n\n<action_notes>\n${notes.join("\n")}\n</action_notes>` : "";
    const action = command ? commandText(command, this.state) : playerInput.slice(0, 4100);
    const messages: Anthropic.MessageParam[] = [
      ...(LONG_CONTEXT && !creating ? this.historyMessages() : []),
      {
        role: "user",
        content: [
          { type: "text", text: this.sceneContext(), cache_control: { type: "ephemeral" } }, // reused across this turn's tool steps
          { type: "text", text: `${refereeBlock}${notesBlock}\n\n<player_action>\n${action}\n</player_action>${BEATS_ENABLED && !creating && !opts.system ? `\n\n<turn_format>\n${DECIDE_NOTE}\n</turn_format>` : ""}` },
        ],
      },
    ];
    let narration = "";
    // names the player hasn't heard are replaced by descriptors as the text streams (src/people.ts)
    const people = creating ? [] : Object.values(this.state.sim.people ?? {});
    let shown = "";
    const gate = new NameGate(people, (out) => {
      shown += out;
      hooks.onText(out);
    });
    let retries = 0;
    let budgetNoted = false;
    let nudged = false;
    let rollNudged = false;
    // the beat (src/beat.ts): decisions checked before prose, for turns in play
    const beatsOn = BEATS_ENABLED && !creating && !opts.system;
    const beatAction = !command && !ooc && !askOnly;
    let beatRejects = 0;
    let softRejected = false; // an overdue hook or a slid position may send a decision back once a turn, apart from real errors
    const startCredits = this.state.player.credits;
    const surfaced = new Set<string>(); // due events already handed to the narrator this turn
    let leakNudged = false;
    let acceptedBeat: Beat | null = null;
    let thinNudged = false;
    const violent = notes.some((n) => n.startsWith("VIOLENCE"));

    for (let step = 0; step <= MAX_STEPS; step++) {
      const lastStep = step === MAX_STEPS;
      if (lastStep && !budgetNoted) {
        // Fold the note into the trailing tool_result message so roles keep alternating.
        const last = messages[messages.length - 1];
        const note: Anthropic.TextBlockParam = { type: "text", text: "Tool budget for this turn is used up. Write the narration now from what you have." };
        if (last.role === "user" && Array.isArray(last.content)) last.content.push(note);
        else messages.push({ role: "user", content: [note] });
        budgetNoted = true;
      }
      const stream = this.client.messages.stream({
        model: MODEL,
        max_tokens: 16000,
        system: [{ type: "text", text: LEAN && !creating ? SYSTEM_PROMPT_LEAN : SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
        tools: beatsOn ? [DECIDE_TOOL, ...TOOLS] : TOOLS,
        // decide first, then write: until the turn's decisions are accepted, the reply must be a tool call
        tool_choice: lastStep ? { type: "none" } : beatsOn && !acceptedBeat ? { type: "any" } : { type: "auto" },
        ...(EFFORT === "none" ? {} : { output_config: { effort: EFFORT } }),
        messages,
      });
      let text = "";
      shown = "";
      gate.beginStep();
      stream.on("text", (d) => {
        // Prose written before a tool call is superseded by the final narration: the player sees one answer, not two.
        if (!text && narration.trim()) {
          hooks.onReset?.();
          narration = "";
        }
        text += d;
        gate.push(d);
      });

      let message: Anthropic.Message;
      try {
        message = await stream.finalMessage();
        gate.flush();
        retries = 0;
      } catch (err) {
        // Retry: unparseable tool input, dropped connections, and errors that
        // arrive mid-stream (overloaded/api_error events carry no HTTP status).
        // Real request errors (auth, bad request, rate limit, credits) go up.
        const retryable =
          !(err instanceof Anthropic.APIError) ||
          err instanceof Anthropic.APIConnectionError ||
          err.status === undefined ||
          err.status === 529 ||
          (err.status !== undefined && err.status >= 500);
        if (!retryable || retries++ >= 2) throw err;
        if (text) hooks.onReset?.();
        gate.reset();
        step--;
        continue;
      }

      if (message.stop_reason === "refusal") {
        narration += shown;
        if (!narration.trim()) narration = "(The scene blurs. The DM won't run that; try something else.)";
        break;
      }

      const toolUses = message.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
      if (message.stop_reason === "max_tokens" && toolUses.length) {
        // A tool call cut off mid-input: never run it. Retry the step.
        if (retries++ >= 2) throw new Error("DM output hit max_tokens mid tool call");
        if (text) hooks.onReset?.();
        gate.reset();
        step--;
        continue;
      }
      // Everything the player saw is part of the narration (and of the DM's memory).
      narration += shown;
      if (toolUses.length === 0) {
        if (!narration.trim() && !nudged && !lastStep) {
          // Ended without narrating: ask once for the narration.
          nudged = true;
          if (message.content.length) messages.push({ role: "assistant", content: message.content });
          const ask: Anthropic.TextBlockParam = { type: "text", text: "Write the narration for the player now." };
          const last = messages[messages.length - 1];
          if (last.role === "user" && Array.isArray(last.content)) last.content.push(ask);
          else messages.push({ role: "user", content: [ask] });
          continue;
        }
        // unshowable prose (markup, first person, a botched substitution): one redo, unseen in the end
        const defect = !creating && !leakNudged && !lastStep ? proseDefect(narration) : null;
        if (defect) {
          leakNudged = true;
          hooks.onReset?.();
          gate.reset();
          narration = "";
          if (message.content.length) messages.push({ role: "assistant", content: message.content });
          const ask: Anthropic.TextBlockParam = { type: "text", text: `That narration can't be shown: ${defect}. Write it again, prose only. The text above is discarded.` };
          const last = messages[messages.length - 1];
          if (last.role === "user" && Array.isArray(last.content)) last.content.push(ask);
          else messages.push({ role: "user", content: [ask] });
          continue;
        }
        // a real action answered with a bookkeeping line ("The fibre is logged, and it's 02:47."): one redo
        const thin = narration.trim().split(/\s+/).filter(Boolean).length < 25;
        if (thin && this.post && !thinNudged && !lastStep && !creating && !command && !opts.system && !ooc && !askOnly) {
          thinNudged = true;
          hooks.onReset?.();
          gate.reset();
          narration = "";
          if (message.content.length) messages.push({ role: "assistant", content: message.content });
          const ask: Anthropic.TextBlockParam = { type: "text", text: "That narration is too thin: it reports bookkeeping instead of showing what happened. Write the full narration of the player's action now (60-150 words, second person, present tense): what they do, what they find or what answers them, ending on something live. The text above is discarded." };
          const last = messages[messages.length - 1];
          if (last.role === "user" && Array.isArray(last.content)) last.content.push(ask);
          else messages.push({ role: "user", content: [ask] });
          continue;
        }
        // an attack is never an automatic hit: a violence turn that narrated without rolling gets one redo
        if (violent && !rollNudged && !lastStep && !this.codeLog.some((c) => /\b(check|roll|contest)\s*\(|START_COMBAT|ATTACK/.test(c))) {
          rollNudged = true;
          hooks.onReset?.();
          gate.reset();
          narration = "";
          if (message.content.length) messages.push({ role: "assistant", content: message.content });
          const ask: Anthropic.TextBlockParam = { type: "text", text: "This turn is an attack, and attacks are never automatic hits: roll it first (send START_COMBAT, or check() the attack against the target), then write the narration again from the rolled result. The text above is discarded." };
          const last = messages[messages.length - 1];
          if (last.role === "user" && Array.isArray(last.content)) last.content.push(ask);
          else messages.push({ role: "user", content: [ask] });
          continue;
        }
        break;
      }
      if (shown) narration += "\n\n";

      messages.push({ role: "assistant", content: message.content });
      const results: Anthropic.ToolResultBlockParam[] = [];
      let decideOnly = true;
      let decided = false; // this step rejected or accepted a decision (not a repeat after acceptance)
      for (const tu of toolUses) {
        if (tu.name === "decide" && beatsOn) {
          if (acceptedBeat) {
            results.push({ type: "tool_result", tool_use_id: tu.id, content: "Already decided this turn. Write the narration now." });
            continue;
          }
          const beat = beatFromInput(tu.input);
          const all = checkBeat(beat, this.state, { action: beatAction, recentChanges: (this.state.sim.beats ?? []).map((b) => b.changes), recentProgress: (this.state.sim.beats ?? []).filter((b) => b.progress !== undefined).map((b) => b.progress!), startCredits, input: playerInput });
          const soft = (e: string) => /^(hooks|player_at):/.test(e);
          const errs = softRejected ? all.filter((e) => !soft(e)) : all;
          const softOnly = errs.length > 0 && errs.every(soft);
          if (errs.length && (softOnly ? !softRejected : beatRejects < 2)) {
            // the decisions don't fit the record: fixed before a word of prose exists
            // soft checks are raised once a turn (alone or alongside real errors); real errors keep their own two retries
            if (errs.some(soft)) softRejected = true;
            if (!softOnly) beatRejects++;
            decided = true;
            hooks.onBeat?.(errs);
            results.push({ type: "tool_result", tool_use_id: tu.id, is_error: true, content: `Not accepted. Fix these and call decide() again:\n- ${errs.join("\n- ")}` });
            continue;
          }
          let now = commitBeat(beat, this.state, startCredits);
          // the clock is code's: say where it stands, how far it moved, and what came due on the way
          const nowAt = this.state.clock.day * 1440 + this.state.clock.minute;
          const passed = nowAt - startMinute;
          now += ` Clock: ${clockLong(this.state.clock)}${passed >= 60 ? `, ${Math.floor(passed / 60)} h ${passed % 60} min after the turn began: show that time passing (the wait, the light, who comes and goes), never as if it were still ${clockString({ day: Math.floor(startMinute / 1440), minute: startMinute % 1440 })}` : ""}.`;
          const due = dueBetween(this.state, startMinute, nowAt).filter((e) => !surfaced.has(e.what));
          due.forEach((e) => surfaced.add(e.what));
          if (due.length) now += ` CAME DUE while it passed (the story set these up; show whether each happened and how the player learns it, never let one silently vanish): ${due.map((e) => `${whenEntry(e)}: ${e.what}`).join("; ")}.`;
          acceptedBeat = beat;
          decided = true;
          results.push({ type: "tool_result", tool_use_id: tu.id, content: `Accepted and recorded. ${now} Now write the narration from it: prose only, second person, adding no specifics it didn't decide; any balance or place you mention is exactly this.` });
          continue;
        }
        decideOnly = false;
        const parsed = RunCodeInput.safeParse(tu.input);
        if (tu.name !== "run_code" || !parsed.success) {
          results.push({
            type: "tool_result",
            tool_use_id: tu.id,
            is_error: true,
            content: `Invalid call. run_code takes {code: string}${beatsOn ? "; decide takes the turn's decisions" : ""}. Got: ${JSON.stringify(tu.input).slice(0, 300)}`,
          });
          continue;
        }
        const res = await runCode(parsed.data.code, this.world, this.state);
        hooks.onCode?.(parsed.data.code, res.ok, res.output);
        this.codeLog.push(`CODE:\n${parsed.data.code}\nRESULT:\n${res.output}`);
        results.push({ type: "tool_result", tool_use_id: tu.id, is_error: !res.ok, content: res.output });
      }
      messages.push({ role: "user", content: results });
      // deciding isn't one of the turn's code calls (rejections are capped above)
      if (decideOnly && decided) step--;
      // the code may have written or renamed people: gate their names from the next step on
      if (!creating) gate.setPeople(Object.values(syncPeople(this.state, this.world)));
    }

    const finalText = narration.trim();
    this.state.turn += 1;
    if (this.state.sim.correction === shownCorrection) this.state.sim.correction = null; // shown once
    if (shownNotice && this.state.sim.moneyNotice === shownNotice) delete this.state.sim.moneyNotice; // shown once
    const locked = this.state.sim.moveLock === true;
    this.state.sim.moveLock = undefined;
    if (!creating) {
      const endMinute = this.state.clock.day * 1440 + this.state.clock.minute;
      const tod = this.state.player.realm === "physical" && !this.lastOoc ? timeLint(finalText, startMinute % 1440, (startMinute % 1440) + (endMinute - startMinute)) : [];
      if (tod.length) this.state.sim.correction = [this.state.sim.correction, ...tod].filter(Boolean).join(" ").slice(0, 1200);
      const stray = beatsOn ? unvettedTimes(finalText, acceptedBeat, this.state) : [];
      if (stray.length) this.state.sim.correction = [this.state.sim.correction, `The narration stated ${stray.join(", ")}, which weren't in your decide() call or the timeline: decide times first. If they're wrong, correct them in-fiction.`].filter(Boolean).join(" ").slice(0, 1200);
      afterNarration(this.state, finalText, gate.learned, command ? "" : playerInput);
      const named = opts.system ? [] : inventedNames(finalText, this.state, this.world);
      if (named.length) this.state.sim.correction = [this.state.sim.correction, `The narration named ${named.map((n) => `"${n}"`).join(", ")} outside dialogue though nobody had introduced them. Strangers stay descriptions ("a broad man in a linesman's jacket") until they give a name aloud; if this person matters, write their npcs/ document with a descriptor: field.`].filter(Boolean).join(" ").slice(0, 1200);
    }
    chronicleTurn(this.state, this.world, playerInput, command, clockString(this.state.clock));
    const elapsed = this.state.clock.day * 1440 + this.state.clock.minute - startMinute;
    this.lastElapsed = elapsed;
    if (!ooc && !askOnly) afterTurn(this.state, elapsed);
    if (!creating) {
      // MEANWHILE notes are shown once
      if (shownNotes.length) this.state.sim.worldNotes = (this.state.sim.worldNotes ?? []).filter((n) => !shownNotes.includes(n));
      try {
        if (elapsed > 0) spreadRumors(this.state, this.world);
        // people's own plans: whatever came due happens now (off-screen, or here)
        const reg = this.state.sim.people ?? {};
        const inScene = new Set(Object.values(reg).filter((x) => x.location === this.state.player.location && onPage(x, finalText)).map((x) => x.id));
        const notes = tickSchedules(this.state, this.world, inScene);
        // booked events whose time came during this turn but weren't handed to the narrator: next turn they must land
        const endAt = this.state.clock.day * 1440 + this.state.clock.minute;
        for (const e of dueBetween(this.state, startMinute, endAt, this.state.turn - 1)) if (!surfaced.has(e.what)) notes.push(`CAME DUE (the story set it up for ${whenEntry(e)}; it's past now): ${e.what}. Show whether it happened and how the player learns it; don't let it silently vanish.`);
        if (notes.length) this.state.sim.worldNotes = [...(this.state.sim.worldNotes ?? []), ...notes].slice(-6);
      } catch {
        /* the world's own life is texture; never break a turn */
      }
    } // talking to the game, or asking what you know, isn't time passing in the world
    if (locked && this.state.player.location !== startLoc) {
      // backstop: move() refuses unrequested moves, but code can still assign player.location directly
      this.state.sim.correction = [this.state.sim.correction, `Last turn moved the player from ${startLoc} to ${this.state.player.location} although they didn't ask to go anywhere. Don't move them unasked; if it already happened in the prose, let them notice where they are and choose.`].filter(Boolean).join(" ").slice(0, 1200);
    }
    // The Director keeps only recent events in memory; the world's history is permanent and searchable.
    const unarchived = this.state.sim.events.filter((e) => !e.archived);
    if (unarchived.length) {
      this.world.append("history.md", unarchived.map((e) => `- [${e.when}] (${e.source}) ${e.text}`).join("\n"));
      for (const e of unarchived) e.archived = true;
    }
    this.state.recent.push({ player: command ? `(${command.toUpperCase()})` : playerInput, dm: finalText });
    if (this.state.recent.length > 20) this.state.recent.splice(0, this.state.recent.length - 20);
    // the turn joins the story log: the conversation, the decision, and every change it made to the record
    logTurn(this.world, this.state, {
      turn: this.state.turn - 1, // the turn this was (its changes were recorded under it)
      start: startMinute,
      player: opts.system ? "(the game begins)" : command ? `(${command.toUpperCase()})` : playerInput.slice(0, 4100),
      dm: finalText,
      ...(acceptedBeat ? { decision: JSON.parse(acceptedBeat.raw || "null") } : {}),
    });
    if (!creating) writeViews(this.state, this.world);
    return finalText;
  }

  /**
   * After a successful turn: the ledger audit, then career planning, chained
   * in the background (the player reads while they run). flush() bounds how
   * long the next turn waits for them.
   */
  private scheduleBackground(playerInput: string, finalText: string, opts: { system?: boolean }, hooks: TurnHooks) {
    const creating = this.state.mode.kind === "creation";
    const codeLog = this.codeLog.join("\n\n");
    let chain = this.pendingAudit ?? Promise.resolve();
    const info = this.turnInfo;
    const said = this.state.recent.at(-1)?.player ?? playerInput;
    const inPlay = !!finalText && !opts.system && !creating && !this.lastOoc;
    // two keys before the ledger may add money or items: the referee AND the record check both say the claim is invented
    const claimed = (info.pre?.pastClaim ?? 0) >= FLAG_AT || (info.pre?.dictating ?? 0) >= FLAG_AT;
    const noWindfall = claimed && info.noRecord;
    // Jev re-reads the finished narration in parallel with the ledger (background: no added latency)
    const dice = (codeLog.match(/check \w+ dc\d+: [^\n]*/g) ?? []).join("; ");
    const postP = this.post && inPlay
      ? this.post({ action: said, narration: finalText, dice, clock: clockString(this.state.clock), elapsed: this.lastElapsed }, { sheet: info.sheetBefore, history: info.historyBefore, tracked: info.trackedBefore, inventory: info.inventory.map((i) => `${i.qty}x ${i.name}`), augments: this.state.player.augments }).catch(() => null)
      : null;
    // No audit during creation: backstory claims ("I'm rich") must not become real items or money.
    if (this.auditor && finalText && !opts.system && !creating && !this.lastOoc) {
      const auditor = this.auditor;
      chain = chain.then(() =>
        auditor(this.client, this.world, this.state, { player: said, narration: finalText, codeLog, noWindfall })
          .then((changes) => {
            repairState(this.state, { location: START_LOCATION });
            if (changes.length) hooks.onAudit?.(changes);
          })
          .catch(() => {}),
      );
    }
    if (postP) {
      chain = chain.then(async () => {
        const post = await postP;
        if (!post) return;
        const p = this.state.player;
        const gained = p.credits > info.credits || p.inventory.some((i) => i.qty > (info.inventory.find((j) => j.name === i.name)?.qty ?? 0));
        const { notes, revertGains } = postFindings(post, { pre: info.pre, noRecord: info.noRecord, rolled: dice.length > 0, delegated: info.delegated, command: info.command, gained });
        if (revertGains) {
          const back: string[] = [];
          if (p.credits > info.credits) (back.push(`${p.credits - info.credits} cyc`), (p.credits = info.credits));
          for (const it of p.inventory) {
            const before = info.inventory.find((j) => j.name === it.name)?.qty ?? 0;
            if (it.qty > before) (back.push(`${it.qty - before}x ${it.name}`), (it.qty = before));
          }
          p.inventory = p.inventory.filter((i) => i.qty > 0);
          this.world.append("journal.md", `- [referee] reversed a payout on an invented claim: ${back.join(", ")}`);
          hooks.onAudit?.([`reversed: ${back.join(", ")} (paid on a claim that never happened)`]);
        }
        if (notes.length) this.state.sim.correction = [this.state.sim.correction, ...notes].filter(Boolean).join(" ").slice(0, 1200);
      });
    }
    if (SCHEDULES_ENABLED && this.post && inPlay && typeof this.client.messages.create === "function") {
      chain = chain.then(async () => {
        for (const person of needsPlan(this.state, this.world)) {
          try {
            const plan = await planSchedule(this.client, this.world, this.state, person);
            if (plan) (this.state.sim.schedules ??= {})[person.id] = plan;
          } catch {
            /* try again on a later turn */
          }
        }
      });
    }
    if (this.planning && !creating && typeof this.client.messages.create === "function") {
      chain = chain.then(async () => {
        const s = this.state.sim;
        // Back off after failures: try again 3 turns later, not every turn.
        if ((s.planRetryTurn ?? 0) > this.state.turn) return;
        try {
          if (!s.career && (this.state.player.flags.ambition || s.threads.some((t) => t.kind === "path"))) {
            const c = await planCareer(this.client, this.world, this.state);
            if (c && !this.state.sim.career) this.state.sim.career = c;
            if (!c) throw new Error("empty plan");
          } else if (s.career && s.replan) {
            const achieved = s.replan;
            const c = await replanCareer(this.client, this.world, this.state, achieved);
            if (!c) throw new Error("empty re-plan");
            this.state.sim.career = c;
            this.state.sim.replan = null; // only once the re-plan actually succeeded
          }
          s.planRetryTurn = 0;
        } catch {
          s.planRetryTurn = this.state.turn + 3;
        }
      });
    }
    // the story views include what the background work just recorded (the ledger's facts, people's plans)
    if (!creating) chain = chain.then(() => {
      try {
        writeViews(this.state, this.world);
      } catch {
        /* views are a convenience; never break play */
      }
    });
    this.pendingAudit = chain;
  }
}
