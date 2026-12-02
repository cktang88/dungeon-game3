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
import { audit } from "./auditor.js";
import { planCareer, replanCareer } from "./planner.js";
import { afterTurn, directorBrief } from "./director.js";
import { START_LOCATION, runCode } from "./sandbox.js";
import { clockString, dayPhase, repairState, tierOf, type GameState } from "./state.js";
import type { World } from "./world.js";

import { EFFORT, MODEL, PROVIDER, makeClient } from "./config.js";
import { referee, verdictHint, type RefereeVerdict } from "./referee.js";
export { MODEL };
const MAX_STEPS = 10; // code calls per turn
const RECENT_TURNS = 6;

const RunCodeInput = z.object({ code: z.string().min(1) });

const TOOLS: Anthropic.Tool[] = [
  {
    name: "run_code",
    description:
      "Run JavaScript (async function body) against the game API described in the system prompt: world files (read/grep/write/append/patch/ls/section), player, dice and checks, inventory, movement, clues, clock and the game-mode state machine (send). Returns console.log output, the returned value, and a one-line state summary — or the error.",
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
  onText(delta: string): void;
  onCode?(code: string, ok: boolean, output: string): void;
  onReferee?(v: RefereeVerdict): void;
  onAudit?(changes: string[]): void;
}

const AUDIT_ENABLED = process.env.AUDIT !== "off";

export class DungeonMaster {
  constructor(
    private world: World,
    private state: GameState,
    private client: Pick<Anthropic, "messages"> = makeClient(),
    private judge: typeof referee = referee,
    private auditor: typeof audit | null = AUDIT_ENABLED ? audit : null,
  ) {}

  private pendingAudit: Promise<void> | null = null;

  /** Wait for the background ledger audit of the previous turn (call before saving/quitting). */
  async flush(): Promise<void> {
    if (this.pendingAudit) await this.pendingAudit;
    this.pendingAudit = null;
  }

  /** Context the DM needs every turn; everything else it greps for. */
  private sceneContext(): string {
    const s = this.state;
    const p = s.player;
    const loc = this.world.read(p.location) ?? `(missing location file ${p.location} — create it)`;
    const npcFile = s.mode.kind === "dialogue" ? this.world.read(s.mode.npc) : null;
    const journal = (this.world.read("journal.md") ?? "").trim().split("\n").slice(-8).join("\n");
    const nonZero = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v));
    const sheet = {
      name: p.name || "(not yet created)",
      pronouns: p.pronouns,
      background: p.background,
      hp: `${p.hp}/${p.maxHp}`,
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
      reputation: nonZero(p.reputation),
      heat: p.heat,
      renown: `${p.renown} (${tierOf(p.renown, s.sim.registry).name})`,
      frontier: p.frontier,
      clues: Object.keys(p.clues),
      flags: p.flags,
      restores: p.restores,
    };
    const recent = s.recent
      .slice(-RECENT_TURNS)
      .map((r) => `PLAYER: ${r.player}\nDM: ${r.dm}`)
      .join("\n\n");

    return [
      `<mode>${modeGuidance(s.mode)}</mode>`,
      `<clock>${clockString(s.clock)} (${/^rhythm:\s*(.+)$/m.exec(loc)?.[1] ?? (p.realm === "physical" ? dayPhase(s.clock) : "this place keeps its own time; see its document")}) — turn ${s.turn}. Narrate consistently with this time; use advance()/downtime() to move it.</clock>`,
      `<player_sheet>${JSON.stringify(sheet)}</player_sheet>`,
      `<director>\n${directorBrief(s)}\n</director>`,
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
    const text = loc.replace(/^---[\s\S]*?---/, "").split("\n## Secrets")[0].trim();
    return this.judge(playerInput, {
      stats: Object.fromEntries(Object.values(s.sim.registry.stats).map((e) => [e.id, e.desc ?? e.name])),
      mode: s.mode.kind,
      locationName: name,
      locationText: text,
      inventory: p.inventory.map((i) => `${i.qty}x ${i.name}`),
      augments: p.augments,
      conditions: p.conditions,
      lastNarration: s.recent.at(-1)?.dm ?? "",
    });
  }

  /**
   * Run one player turn. `opts.system` marks game-injected prompts (the cold
   * open): no referee, no audit.
   */
  async turn(playerInput: string, hooks: TurnHooks, opts: { system?: boolean } = {}): Promise<string> {
    await this.flush();
    repairState(this.state, { location: START_LOCATION });
    const startMinute = this.state.clock.day * 1440 + this.state.clock.minute;
    const codeLog: string[] = [];
    let verdict: RefereeVerdict | null = null;
    if (!opts.system) {
      try {
        verdict = await this.refereeHints(playerInput);
      } catch {
        verdict = null; // the referee is advisory; never let it break a turn
      }
    }
    if (verdict) hooks.onReferee?.(verdict);
    let hint = "";
    try {
      hint = verdict ? verdictHint(verdict) : "";
    } catch {
      hint = "";
    }
    const refereeBlock = hint
      ? `\n\n<referee model="jev">\nA fast classifier's read of this action. Advisory: you make the final call, but don't hand out easy success where it flags risk or implausibility.\n${hint}\n</referee>`
      : "";
    const messages: Anthropic.MessageParam[] = [
      {
        role: "user",
        content: `${this.sceneContext()}${refereeBlock}\n\n<player_action>\n${playerInput}\n</player_action>`,
      },
    ];
    let narration = "";
    let retries = 0;
    let budgetNoted = false;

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
        system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
        tools: TOOLS,
        tool_choice: lastStep ? { type: "none" } : { type: "auto" },
        ...(EFFORT === "none" ? {} : { output_config: { effort: EFFORT } }),
        messages,
      });
      let text = "";
      stream.on("text", (d) => {
        text += d;
        hooks.onText(d);
      });

      let message: Anthropic.Message;
      try {
        message = await stream.finalMessage();
        retries = 0;
      } catch (err) {
        // Retry an unparseable tool input or a dropped connection a couple of
        // times; real API errors (auth, rate limit, bad request) go up.
        const retryable = !(err instanceof Anthropic.APIError) || err instanceof Anthropic.APIConnectionError;
        if (!retryable || retries++ >= 2) throw err;
        if (text) hooks.onText("\n");
        step--;
        continue;
      }

      // Everything the player saw is part of the narration (and of the DM's memory).
      narration += text;
      if (message.stop_reason === "refusal") {
        if (!narration.trim()) narration = "(The scene blurs. The DM won't run that; try something else.)";
        break;
      }

      const toolUses = message.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
      if (toolUses.length === 0) break;
      if (message.stop_reason === "max_tokens") throw new Error("DM output hit max_tokens mid tool call");
      if (text) narration += "\n\n";

      messages.push({ role: "assistant", content: message.content });
      const results: Anthropic.ToolResultBlockParam[] = [];
      for (const tu of toolUses) {
        const parsed = RunCodeInput.safeParse(tu.input);
        if (tu.name !== "run_code" || !parsed.success) {
          results.push({
            type: "tool_result",
            tool_use_id: tu.id,
            is_error: true,
            content: `Invalid call. run_code takes {code: string}. Got: ${JSON.stringify(tu.input).slice(0, 300)}`,
          });
          continue;
        }
        const res = await runCode(parsed.data.code, this.world, this.state);
        hooks.onCode?.(parsed.data.code, res.ok, res.output);
        codeLog.push(`CODE:\n${parsed.data.code}\nRESULT:\n${res.output}`);
        results.push({ type: "tool_result", tool_use_id: tu.id, is_error: !res.ok, content: res.output });
      }
      messages.push({ role: "user", content: results });
    }

    const finalText = narration.trim();
    this.state.turn += 1;
    const elapsed = this.state.clock.day * 1440 + this.state.clock.minute - startMinute;
    afterTurn(this.state, elapsed);
    // The Director keeps only recent events in memory; the world's history is permanent and searchable.
    const unarchived = this.state.sim.events.filter((e) => !e.archived);
    if (unarchived.length) {
      try {
        this.world.append("history.md", unarchived.map((e) => `- [${e.when}] (${e.source}) ${e.text}`).join("\n"));
        for (const e of unarchived) e.archived = true;
      } catch {
        /* history is best-effort */
      }
    }
    if (this.auditor && finalText && !opts.system) {
      const auditor = this.auditor;
      const prev = this.pendingAudit ?? Promise.resolve();
      this.pendingAudit = prev.then(() => auditor(this.client, this.world, this.state, { player: playerInput, narration: finalText, codeLog: codeLog.join("\n\n") })
        .then((changes) => {
          repairState(this.state, { location: START_LOCATION });
          if (changes.length) hooks.onAudit?.(changes);
        })
        .catch(() => {}));
    }
    // Career planning runs after the audit, in the background: a first plan once
    // the ambition is known, and a re-plan whenever a milestone was achieved.
    if (this.auditor && this.state.mode.kind !== "creation") {
      const prev = this.pendingAudit ?? Promise.resolve();
      this.pendingAudit = prev.then(async () => {
        try {
          const s = this.state.sim;
          if (!s.career && (this.state.player.flags.ambition || s.threads.some((t) => t.kind === "path"))) {
            const c = await planCareer(this.client, this.world, this.state);
            if (c && !this.state.sim.career) this.state.sim.career = c;
          } else if (s.career && s.replan) {
            const achieved = s.replan;
            s.replan = null;
            const c = await replanCareer(this.client, this.world, this.state, achieved);
            if (c) this.state.sim.career = c;
          }
        } catch {
          /* planning is best-effort */
        }
      });
    }
    this.state.recent.push({ player: playerInput, dm: finalText });
    if (this.state.recent.length > 20) this.state.recent.splice(0, this.state.recent.length - 20);
    return finalText;
  }
}
