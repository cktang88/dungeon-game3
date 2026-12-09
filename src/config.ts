/**
 * Provider config. Two ways to run the DM:
 *   OPENROUTER_API_KEY  -> Haiku 5.5 through OpenRouter's Anthropic-compatible
 *                          /v1/messages endpoint, plus Jev as the referee
 *   ANTHROPIC_API_KEY   -> Haiku 5.5 direct from Anthropic (no referee unless
 *                          OPENROUTER_API_KEY is also set)
 * OpenRouter wins when both are set, unless DM_PROVIDER=anthropic.
 */
import Anthropic from "@anthropic-ai/sdk";

export const OPENROUTER_KEY = process.env.OPENROUTER_API_KEY;

export const PROVIDER: "openrouter" | "anthropic" =
  process.env.DM_PROVIDER === "anthropic" || !OPENROUTER_KEY ? "anthropic" : "openrouter";

export const MODEL =
  process.env.DM_MODEL ?? (PROVIDER === "openrouter" ? "anthropic/claude-haiku-5.5" : "claude-haiku-5-5");

/**
 * The model for background work that runs every turn but is never shown as prose:
 * the ledger auditor, people's schedules, the career planner. Defaults to the
 * DM's model; any OpenRouter model that does tool-free JSON well works (e.g.
 * meta/muse-ember-1.1:free, a fast reasoning model: keep effort low).
 */
export const BG_MODEL = process.env.BG_MODEL ?? MODEL;

/** "none" omits output_config entirely (if a proxy rejects it). */
const EFFORTS = ["low", "medium", "high", "xhigh", "max", "none"] as const;
const rawEffort = (process.env.DM_EFFORT ?? "").trim().toLowerCase();
if (rawEffort && !(EFFORTS as readonly string[]).includes(rawEffort)) console.error(`[config] DM_EFFORT="${process.env.DM_EFFORT}" is not one of ${EFFORTS.join("/")}; using medium`);
export const EFFORT = ((EFFORTS as readonly string[]).includes(rawEffort) ? rawEffort : "medium") as (typeof EFFORTS)[number];

// Benchmarked with scripts/compare-referee.ts (2 runs each, game thresholds):
// pre-turn  liquid/d1.2-ultra 60/60 vs jev-1.14 56/60 (Jev: false "claimed past" alarms, missed old-era tech), p50 ~285ms vs ~157ms
// post-turn jev-1.14 71/72 vs d1.2-ultra 70/72; it runs in the background, so latency doesn't matter there
export const REFEREE_MODEL = process.env.REFEREE_MODEL ?? "liquid/d1.2-ultra";
export const REFEREE_POST_MODEL = process.env.REFEREE_POST_MODEL ?? "typesafe/jev-1.14";
export const REFEREE_ENABLED = Boolean(OPENROUTER_KEY) && process.env.REFEREE !== "off";

export function makeClient(): Anthropic {
  if (PROVIDER === "openrouter") {
    return new Anthropic({
      baseURL: "https://openrouter.ai/api",
      apiKey: null,
      authToken: OPENROUTER_KEY,
      defaultHeaders: { "X-Title": "Saltgrave" },
    });
  }
  return new Anthropic();
}
