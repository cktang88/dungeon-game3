/**
 * The career-ladder planner.
 *
 * Adversarial reviews showed the DM letting the mystery hijack every life
 * path: nothing told it what "the next step" in a cook's or cop's career
 * concretely was. Once the player's ambition is known, this builds a concrete
 * ladder (ranks, titles, wages, one specific milestone per rank, and a first
 * rung: who, where, what), grounded in lore/lifepaths.md. The Director shows
 * the next milestone every turn; the ledger auditor promotes the player when
 * the narration shows a milestone met.
 */
import type Anthropic from "@anthropic-ai/sdk";
import { EFFORT, MODEL } from "./config.js";
import { FACTIONS, type GameState, type Ladder } from "./state.js";
import type { World } from "./world.js";

const SYSTEM = `You design career ladders for an open-ended text RPG set in 2100 (post-superintelligence; Minds can't rule; humans are paid for signature, presence, provenance, taste and trust; most of the economy is in the Manifold virtual universe; the physical city is Saltgrave, starting street Kettle Street in the Ninth Ward). Given the player's ambition, their background, and reference notes, output ONLY a JSON object:
{"path": short id, "title": "the ambition in a few words", "employer": faction id or org,
 "ranks": [{"rank":0-5, "title": string, "wage": cycles/day, "milestone": "a concrete, playable achievement that earns THIS rank (who must be convinced or what must be done, where)"}],  (exactly 6 entries, ranks 0..5; rank 0 is the outsider with milestone "" )
 "first_rung": {"who": "a named person with a one-line description", "where": "a specific place near Kettle Street (or a Manifold Commons shard for virtual paths)", "task": "a small, doable trial they will offer the player right away"}}
Milestones must be about the path itself (cooking, policing, building worlds, research...), not about any mystery. Wages for legal work: rank1 30-60, rank2 60-120, rank3 120-220, rank4 220-400, rank5 400+; criminal paths are lumpier. Faction ids: ${FACTIONS.join(", ")}.`;

export async function planLadder(client: Pick<Anthropic, "messages">, world: World, state: GameState): Promise<Ladder | null> {
  const p = state.player;
  const ambition = String(p.flags.ambition ?? state.sim.threads.find((t) => t.kind === "path")?.title ?? "");
  if (!ambition) return null;
  const refs = world
    .search(`${ambition} ${p.background}`, { dir: "lore/lifepaths.md", limit: 3 })
    .map((h) => `## ${h.section}\n${world.section("lore/lifepaths.md", h.section ?? "") ?? ""}`.slice(0, 2500))
    .join("\n\n");
  const r = await client.messages.create({
    model: MODEL,
    max_tokens: 4000,
    ...(EFFORT === "none" ? {} : { output_config: { effort: "low" as const } }),
    system: SYSTEM,
    messages: [{ role: "user", content: `AMBITION: ${ambition}\nBACKGROUND: ${p.background}\nCURRENT JOB: ${JSON.stringify(p.occupation)}\n\nREFERENCE (lore/lifepaths.md):\n${refs || "(none matched; invent in the same style)"}` }],
  });
  const text = r.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  const raw = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)) as Partial<Ladder> & { first_rung?: Ladder["firstRung"] };
  if (!Array.isArray(raw.ranks) || raw.ranks.length < 2) return null;
  const ranks = raw.ranks
    .slice(0, 6)
    .map((x, i) => ({ rank: i, title: String(x.title ?? `rank ${i}`), wage: Math.max(0, Math.round(Number(x.wage) || 0)), milestone: String(x.milestone ?? "") }));
  const ladder: Ladder = {
    path: String(raw.path ?? "custom"),
    title: String(raw.title ?? ambition),
    employer: String(raw.employer ?? "self"),
    ranks,
    rank: 0,
    firstRung: raw.first_rung ? { who: String(raw.first_rung.who ?? ""), where: String(raw.first_rung.where ?? ""), task: String(raw.first_rung.task ?? "") } : null,
  };
  const slug = ladder.path.replace(/^.*\//, "").replace(/\.md$/, "").replace(/^path-/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "custom";
  ladder.path = slug;
  world.write(
    `careers/${slug}.md`,
    `---\ntype: career\nname: ${ladder.title}\nfaction: ${ladder.employer}\n---\n# ${ladder.title}\n${ranks.map((x) => `- rank ${x.rank} **${x.title}** (${x.wage} cyc/day)${x.milestone ? `: ${x.milestone}` : ""}`).join("\n")}\n## First rung\n${ladder.firstRung ? `${ladder.firstRung.who}, at ${ladder.firstRung.where}: ${ladder.firstRung.task}` : "-"}`,
  );
  return ladder;
}

/** Promote one rank on the ladder (called when a milestone is met). */
export function promote(state: GameState): string | null {
  const l = state.sim.ladder;
  if (!l || l.rank >= l.ranks.length - 1) return null;
  l.rank += 1;
  l.firstRung = null;
  const r = l.ranks[l.rank];
  return `${r.title}|${r.wage}|${l.path}|${l.employer}`;
}
