/**
 * The ledger auditor: keeps game state honest.
 *
 * The adversarial review found the DM narrating consequences it never
 * recorded: items confiscated in prose but still in the inventory, the
 * player "logged by Quiet Division" with no heat, evidence never becoming
 * clues. After each turn, a cheap model call compares the narration with
 * what the DM actually wrote in code and returns only the MISSING changes,
 * which are applied through the same game API. It runs in the background
 * while the player reads, and fails open.
 */
import type Anthropic from "@anthropic-ai/sdk";
import { MODEL } from "./config.js";
import { makeApi } from "./sandbox.js";
import { FACTIONS, type GameState } from "./state.js";
import type { World } from "./world.js";

interface Delta {
  items_gained?: Array<{ name: string; qty?: number; notes?: string }>;
  items_lost?: Array<{ name: string; qty?: number }>;
  credits_delta?: number;
  heat?: Array<{ who: string; delta: number }>;
  rep?: Array<{ faction: string; delta: number }>;
  conditions_added?: string[];
  conditions_removed?: string[];
  facts?: string[];
}

const SYSTEM = `You are the bookkeeper for a text RPG. The narrator described what happened this turn, and separately ran code that recorded state changes. Your job: find state changes the narration CLEARLY says happened to the player character but that the code did NOT record. Be conservative: only concrete, unambiguous events (an item handed over or taken, money paid or received, an authority logging or flagging the player, a faction clearly pleased or angered, an injury or condition starting or ending). Never invent. Never duplicate something the code already did.
Output ONLY a JSON object, with any of these keys (omit empty ones; output {} if nothing is missing):
{"items_gained":[{"name","qty","notes"}], "items_lost":[{"name","qty"}], "credits_delta":number, "heat":[{"who":"<jurisdiction or faction id>","delta":1}], "rep":[{"faction":"<faction id>","delta":-1}], "conditions_added":[string], "conditions_removed":[string], "facts":[string]}
Faction ids: ${FACTIONS.join(", ")}. "facts" = up to 2 short durable facts worth remembering (a promise made, a debt owed, a name learned).`;

export async function audit(
  client: Pick<Anthropic, "messages">,
  world: World,
  state: GameState,
  turn: { player: string; narration: string; codeLog: string },
): Promise<string[]> {
  const p = state.player;
  const sheet = {
    inventory: p.inventory.map((i) => `${i.qty}x ${i.name}`),
    cycles: p.credits,
    heat: p.heat,
    conditions: p.conditions,
    occupation: p.occupation?.title ?? null,
  };
  const r = await client.messages.create({
    model: MODEL,
    max_tokens: 3000,
    output_config: { effort: "low" },
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: `PLAYER ACTION: ${turn.player}\n\nNARRATION:\n${turn.narration}\n\nCODE THE NARRATOR RAN (and its logs):\n${turn.codeLog.slice(-6000) || "(none)"}\n\nSTATE NOW: ${JSON.stringify(sheet)}`,
      },
    ],
  });
  const text = r.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  if (!json) return [];
  const d = JSON.parse(json) as Delta;
  const logs: string[] = [];
  const api = makeApi(world, state, logs);
  const clamp = (n: unknown) => Math.max(-2, Math.min(2, Math.round(Number(n) || 0)));
  for (const it of d.items_gained ?? []) if (it?.name) api.give(String(it.name), Math.max(1, Number(it.qty) || 1), it.notes);
  for (const it of d.items_lost ?? []) {
    if (!it?.name) continue;
    const have = p.inventory.find((i) => i.name.toLowerCase() === String(it.name).toLowerCase());
    if (have) api.take(have.name, Math.min(have.qty, Math.max(1, Number(it.qty) || 1)));
  }
  const cd = Math.round(Number(d.credits_delta) || 0);
  if (cd > 0) api.earn(Math.min(cd, 5000), "(ledger)");
  else if (cd < 0) p.credits = Math.max(0, p.credits + Math.max(cd, -5000));
  for (const h of d.heat ?? []) if (h?.who && clamp(h.delta)) api.heat(String(h.who), clamp(h.delta));
  for (const r2 of d.rep ?? []) if (FACTIONS.includes(r2?.faction as (typeof FACTIONS)[number]) && clamp(r2.delta)) api.rep(r2.faction, clamp(r2.delta));
  for (const c of d.conditions_added ?? []) if (c && !p.conditions.includes(c)) p.conditions.push(String(c));
  for (const c of d.conditions_removed ?? []) p.conditions = p.conditions.filter((x) => x.toLowerCase() !== String(c).toLowerCase());
  for (const f of (d.facts ?? []).slice(0, 2)) api.note(`[ledger] ${f}`);
  if (logs.length || d.facts?.length || d.conditions_added?.length) world.append("journal.md", `- [ledger] ${[...logs, ...(d.facts ?? [])].join("; ")}`);
  return logs;
}
