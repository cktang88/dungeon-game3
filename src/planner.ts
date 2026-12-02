/**
 * The career planner: careers grow in whatever direction the player goes.
 *
 * There's no fixed list of paths and no fixed ladder. From the player's
 * ambition and background (and later, from what they've actually done and
 * how they play), this proposes where they stand and a handful of concrete
 * directions they could grow next, each with a playable milestone. When one
 * is achieved, it re-plans from the new position. The DM can also add a
 * branch the player invents (sandbox branch()), so the set of directions is
 * never closed. lore/lifepaths.md is a seed library for inspiration only.
 */
import type Anthropic from "@anthropic-ai/sdk";
import { EFFORT, MODEL } from "./config.js";
import { compassLabel, type Branch, type Career, type GameState } from "./state.js";
import type { World } from "./world.js";

const SYSTEM = `You plan careers for an open-ended text RPG set in 2100 (post-superintelligence; the Minds can't rule; humans are paid for signature, presence, provenance, taste and trust; most of the economy is in the Manifold virtual universe; currency is cycles; the physical city is Saltgrave, starting street Kettle Street). Careers are NOT fixed ladders: there are no ranks, and anything goes. Hybrids are welcome (a cook who smuggles, a cop who preaches). Read the player's ambition, background, what they've actually done, their moral compass and their playstyle, and propose where they stand now and 3-4 DIFFERENT directions they could grow next. At least one should extend what they're already doing, one should fit their playstyle or moral drift (redemption, temptation, a gray compromise...), and one should surprise them. Each milestone must be concrete and playable within a few scenes (who must be convinced or what must be done, where), and about the career itself rather than any mystery. Wages are rough cycles/day: early 20-60, established 60-150, serious 150-400, power 400+; crime is lumpier.
Output ONLY JSON:
{"title": "the arc in a few words", "position": {"title": string, "wage": number, "employer": string},
 "branches": [{"direction": short label, "title": position it leads to, "wage": number, "milestone": string, "fits": "what in their play this grows from"}],
 "first_rung": {"who": "a named person, one line", "where": "a specific place near Kettle Street (or a Manifold Commons shard)", "task": "a small doable trial offered right away"} or null}`;

async function ask(client: Pick<Anthropic, "messages">, content: string) {
  const r = await client.messages.create({
    model: MODEL,
    max_tokens: 4000,
    ...(EFFORT === "none" ? {} : { output_config: { effort: "low" as const } }),
    system: SYSTEM,
    messages: [{ role: "user", content }],
  });
  const text = r.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)) as {
    title?: string;
    position?: { title?: string; wage?: number; employer?: string };
    branches?: Array<Partial<Branch>>;
    first_rung?: Career["firstRung"];
  };
}

function context(world: World, state: GameState, extra: string) {
  const p = state.player;
  const ambition = String(p.flags.ambition ?? state.sim.threads.find((t) => t.kind === "path")?.title ?? "(none stated; infer from how they play)");
  const recent = state.recent.slice(-6).map((r) => `- ${r.player}`).join("\n");
  const refs = world
    .search(`${ambition} ${p.background} ${p.occupation?.title ?? ""}`, { dir: "lore/lifepaths.md", limit: 3 })
    .map((h) => (world.section("lore/lifepaths.md", h.section ?? "") ?? h.snippet).slice(0, 1500))
    .join("\n---\n");
  return `AMBITION: ${ambition}
BACKGROUND: ${p.background}
CURRENT JOB: ${JSON.stringify(p.occupation)}
CAREER SO FAR: ${JSON.stringify(state.sim.career?.history ?? [])}
MORAL COMPASS: ${compassLabel(p.arc)} ${JSON.stringify(p.arc.compass)}; defining moments: ${JSON.stringify(p.arc.moments.slice(-4))}
REPUTATION: ${JSON.stringify(Object.fromEntries(Object.entries(p.reputation).filter(([, v]) => v)))}
KNOWN FACTIONS / ORGS (employers can also be any crew or org they've joined or founded): ${Object.keys(state.sim.registry.factions).join(", ")}
WHAT THEY'VE BEEN DOING (recent actions):
${recent || "(just started)"}
${extra}
SEED LIBRARY (inspiration only, not a menu):
${refs || "(none matched; invent freely)"}`;
}

function toCareer(raw: Awaited<ReturnType<typeof ask>>, prev: Career | null, state: GameState): Career | null {
  if (!Array.isArray(raw.branches) || !raw.branches.length) return null;
  const n = (prev?.history.length ?? 0) + 1;
  return {
    title: String(raw.title ?? prev?.title ?? state.player.flags.ambition ?? "a life"),
    position: {
      title: String(raw.position?.title ?? state.player.occupation?.title ?? "nobody yet"),
      wage: Math.max(0, Math.round(Number(raw.position?.wage) || state.player.occupation?.wage || 0)),
      employer: String(raw.position?.employer ?? state.player.occupation?.employer ?? "self"),
    },
    history: prev?.history ?? [],
    branches: raw.branches.slice(0, 5).map((b, i) => ({
      id: `b${n}-${i + 1}`,
      direction: String(b.direction ?? b.title ?? "onward"),
      title: String(b.title ?? b.direction ?? "something new"),
      wage: Math.max(0, Math.round(Number(b.wage) || 0)),
      milestone: String(b.milestone ?? ""),
      ...(b.fits ? { fits: String(b.fits) } : {}),
    })),
    firstRung: raw.first_rung && raw.first_rung.task ? { who: String(raw.first_rung.who ?? ""), where: String(raw.first_rung.where ?? ""), task: String(raw.first_rung.task) } : null,
  };
}

function writeDoc(world: World, c: Career) {
  world.write(
    "careers/current.md",
    `---\ntype: career\nname: ${c.title}\n---\n# ${c.title}\nNow: **${c.position.title}** (${c.position.employer}, ~${c.position.wage} cyc/day)\n## Done\n${c.history.map((h) => `- ${h}`).join("\n") || "-"}\n## Open directions\n${c.branches.map((b) => `- [${b.id}] ${b.direction} → ${b.title} (~${b.wage}/day): ${b.milestone}${b.fits ? ` (grows from: ${b.fits})` : ""}`).join("\n")}`,
  );
}

/** First plan, once the player's ambition is known. */
export async function planCareer(client: Pick<Anthropic, "messages">, world: World, state: GameState): Promise<Career | null> {
  const c = toCareer(await ask(client, context(world, state, "This is the START of their career: they're nobody. Include a first_rung.")), null, state);
  if (c) writeDoc(world, c);
  return c;
}

/** Re-plan after a milestone (or a big change of direction): new branches from where they actually are now. */
export async function replanCareer(client: Pick<Anthropic, "messages">, world: World, state: GameState, achieved: string): Promise<Career | null> {
  const prev = state.sim.career ?? null;
  const c = toCareer(await ask(client, context(world, state, `JUST ACHIEVED: ${achieved}. They now hold this new position. Propose fresh directions from HERE (first_rung null).`)), prev, state);
  if (c) {
    c.firstRung = null;
    writeDoc(world, c);
  }
  return c;
}

/**
 * Apply an achieved branch immediately (position + history), without waiting
 * for the re-plan. Returns the branch, or null if the id doesn't match.
 */
export function achieve(state: GameState, branchIdOrText: string): Branch | null {
  const c = state.sim.career;
  if (!c) return null;
  const b =
    c.branches.find((x) => x.id === branchIdOrText) ??
    c.branches.find((x) => branchIdOrText.toLowerCase().includes(x.direction.toLowerCase()) || branchIdOrText.toLowerCase().includes(x.title.toLowerCase()));
  if (!b) return null;
  c.history.push(`${b.title}: ${b.milestone}`);
  c.position = { title: b.title, wage: b.wage, employer: c.position.employer };
  c.branches = c.branches.filter((x) => x !== b);
  c.firstRung = null;
  return b;
}
