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
import { BG_MODEL, EFFORT } from "./config.js";
import { arcShape, compassLabel, type Branch, type Career, type GameState } from "./state.js";
import type { World } from "./world.js";

const SYSTEM = `You plan careers for an open-ended text RPG set in 2100 (post-superintelligence; the Minds can't rule; humans are paid for signature, presence, provenance, taste and trust; most of the economy is in the Manifold virtual universe; currency is cycles; the physical city is Saltgrave, starting street Kettle Street). Careers are NOT fixed ladders: there are no ranks, and anything goes. Hybrids are welcome (a cook who smuggles, a cop who preaches). Read the player's ambition, background, what they've actually done, their moral compass and their playstyle, and propose where they stand now and 3-4 DIFFERENT directions they could grow next. At least one should extend what they're already doing, one should fit their playstyle or moral drift (redemption, temptation, a gray compromise...), and one should surprise them. Rules:
- At least one direction must LITERALLY fit the stated ambition (a crime-family enforcer goal gets a collector/enforcer branch with a named boss; a thief gets a first small job with a mark and a payout; a cook gets a station on a real line).
- The first rung must take place in the ambition's own setting: a working kitchen for cooks, the Lyceum or a lab for science, INSIDE the Manifold (diving through a cradle or pod into a shard) for virtual-world builders, a Covenant office or the Accord Registry for officials, a crew's job for criminals.
- Every milestone is concrete and reachable within 3-6 scenes from where they stand (who must be convinced or what must be done, where), about the career itself rather than any mystery, and grounded only in facts already established; never invent backstory for the player.
- Every person you name must be a plausible new NPC who can be met near Kettle Street or on Kettle Commons (its Manifold face); prefer people already in play.
- Crime milestones are real crimes. Never attach conditions that make them harmless ("without hurting anyone", "return it", "repay", "a mark who deserves it"): the player decides how kind to be.
- Criminal ambitions get at least two crime directions (one with an unsympathetic mark: a cheat, a bully, a rich fool) and never quietly turn into honest work unless the player chooses it.
- If the ambition starts dark (enforcer, crook, turncoat), the first rung is that dark work itself, with a built-in pressure point (someone sympathetic to collect from, a job that hurts a bystander) so the player's moral choices have something to bite on.
- Political or official ambitions get rungs in Covenant service, ward stewardship, delegation-gathering in the Liquid Ward, or witness/clerk work at the Accord Registry.
- Keep the first rung and milestones clear of the city's hidden conspiracy (memory clinics, Halden-Ito, Quiet Division, the drowned dead): the career stands on its own.
- Translate to the setting: there are no ministries, departments or 20th-century civil services. Government is Covenant administration (Civic Steward, Halden-Ito Charter, the Exchange, Liquid Ward, Works Guild...) and the human-run Accord Registry; credentials are Mind-witnessed trials, Covenant terms, guild vouching. Wages are rough cycles/day: early 20-60, established 60-150, serious 150-400, power 400+; crime is lumpier.
Output ONLY JSON:
{"title": "the arc in a few words", "position": {"title": string, "wage": number, "employer": string},
 "branches": [{"direction": short label, "title": position it leads to, "wage": number, "milestone": string, "fits": "what in their play this grows from"}],
 "first_rung": {"who": "a named person, one line", "where": "a specific place near Kettle Street, or inside the Manifold (Kettle Commons, Builders' Row, a shard) for Manifold ambitions", "task": "a small doable trial offered right away"} or null}`;

async function ask(client: Pick<Anthropic, "messages">, content: string) {
  const r = await client.messages.create({
    model: BG_MODEL,
    max_tokens: 4000,
    ...(EFFORT === "none" ? {} : { output_config: { effort: "low" as const } }),
    system: SYSTEM,
    messages: [{ role: "user", content }],
  }, { timeout: 30_000, maxRetries: 1 });
  const text = r.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  return firstJsonObject(text) as {
    title?: string;
    position?: { title?: string; wage?: number; employer?: string };
    branches?: Array<Partial<Branch>>;
    first_rung?: Career["firstRung"];
  };
}

/** Parse the first balanced {...} object in model text ("Sure! {...} and {...}" works). */
export function firstJsonObject(text: string): Record<string, unknown> {
  const start = text.indexOf("{");
  if (start < 0) throw new Error("no JSON object in model output");
  let depth = 0;
  let inStr = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (ch === "\\") i++;
      else if (ch === '"') inStr = false;
    } else if (ch === '"') inStr = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return JSON.parse(text.slice(start, i + 1));
  }
  throw new Error("unbalanced JSON object in model output");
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
CURRENT JOB: ${JSON.stringify(p.occupation)}${p.occupation?.backstory ? " (their pre-game day job: backstory, NOT their career; don't 'extend' it unless the ambition is about it)" : ""}
CAREER SO FAR: ${JSON.stringify(state.sim.career?.history.slice(-10) ?? [])}
DIRECTIONS STILL OPEN (keep any that still make sense; ones the player invented, ids with -x, stay regardless): ${JSON.stringify(state.sim.career?.branches.map((b) => `${b.direction} → ${b.title}`) ?? [])}
MORAL COMPASS: ${compassLabel(p.arc)} ${JSON.stringify(p.arc.compass)}; defining moments: ${JSON.stringify(p.arc.moments.slice(-4))}
REPUTATION: ${JSON.stringify(Object.fromEntries(Object.entries(p.reputation).filter(([, v]) => v)))}
KNOWN FACTIONS / ORGS (employers can also be any crew or org they've joined or founded): ${Object.keys(state.sim.registry.factions).join(", ")}
WHAT THEY'VE BEEN DOING (recent actions):
${recent || "(just started)"}
${extra}
SEED LIBRARY (inspiration only, not a menu):
${refs || "(none matched; invent freely)"}`;
}

const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "");

/** Words that tie a career to the hidden conspiracy. Until the player digs in, careers stay clear of it. */
const MYSTERY_RE = /\b(halden|ito|ninefold|quiet division|tideline|echo(es)?|recall clinic|memory clinic|the drowned dead|drown(ed|ing)? (dead|victims?|memories)|memorial shards? for the drowned|choir|meridian|2061)\b/i;
/** Conditions that quietly make a crime harmless. The player decides how kind to be, not the planner. */
const MERCY_RIDER = /\b(without (hurting|harming|breaking|raising|violence|anyone)|no one (gets )?hurt|nobody (gets )?hurt|return(ing)? (it|them|the)|repa(y|id)|fairly|conscience|deserves? (it|what))\b/i;

/** Does a first rung fit the ambition's shape? (crime for crooks, inside the Manifold for builders) */
export function rungFits(state: GameState, rung: Career["firstRung"]): boolean {
  if (!rung) return false;
  const shape = arcShape(`${state.player.flags.ambition ?? ""} ${state.player.flags.creation_said ?? ""}`);
  const text = `${rung.where} ${rung.task}`.toLowerCase();
  if (shape.manifold && !/manifold|shard|commons|cradle|pod|dive|plot|builders'? row/.test(text)) return false;
  if (shape.dark && (MERCY_RIDER.test(text) || !/steal|lift|swipe|pinch|rob|heist|fence|collect|lean on|squeeze|smuggl|run (a|the)|carry|con|forge|break in|crack|mark|job|score|take/.test(text))) return false;
  return true;
}

function toCareer(raw: Awaited<ReturnType<typeof ask>>, prev: Career | null, state: GameState): Career | null {
  const clean = (state.sim.mysteryPull ?? 0) < 3;
  const dark = arcShape(`${state.player.flags.ambition ?? ""} ${state.player.flags.creation_said ?? ""}`).dark;
  const tainted = (b: unknown) => clean && MYSTERY_RE.test(JSON.stringify(b ?? ""));
  if (raw.first_rung && tainted(raw.first_rung)) raw.first_rung = null;
  const branches = (Array.isArray(raw.branches) ? raw.branches : [])
    .filter((b): b is Partial<Branch> => !!b && typeof b === "object" && !tainted(b))
    // a crook's branches keep their teeth: strip a mercy rider by dropping that milestone's branch only if others remain
    .filter((b, _i, all) => !(dark && MERCY_RIDER.test(String(b.milestone ?? "")) && all.filter((x) => !MERCY_RIDER.test(String(x.milestone ?? ""))).length >= 2))
    .map((b) => ({ direction: str(b.direction) || str(b.title), title: str(b.title) || str(b.direction), wage: Math.max(0, Math.min(1e6, Math.round(Number(b.wage) || 0))), milestone: str(b.milestone, 400), fits: str(b.fits) }))
    .filter((b) => b.direction.length >= 3 && b.title.length >= 2)
    .slice(0, 5);
  if (!branches.length) return null;
  let seq = prev?.seq ?? prev?.history.length ?? 0;
  seq += 1;
  const planned: Branch[] = branches.map((b, i) => ({ id: `b${seq}-${i + 1}`, direction: b.direction, title: b.title, wage: b.wage, milestone: b.milestone, ...(b.fits ? { fits: b.fits } : {}) }));
  // directions the player invented (branch()) survive a re-plan
  const invented = (prev?.branches ?? []).filter((b) => b.id.includes("-x"));
  const p = state.player;
  const fr = raw.first_rung && typeof raw.first_rung === "object" ? raw.first_rung : null;
  return {
    title: str(raw.title) || prev?.title || String(p.flags.ambition ?? "a life"),
    position: {
      // the job they actually hold wins over the planner's guess
      title: (p.occupation && !p.occupation.backstory ? p.occupation.title : "") || str(raw.position?.title) || prev?.position.title || p.occupation?.title || "nobody yet",
      wage: Math.max(0, Math.min(1e6, Math.round(p.occupation && !p.occupation.backstory ? p.occupation.wage : Number(raw.position?.wage) || prev?.position.wage || 0))),
      employer: (p.occupation && !p.occupation.backstory ? p.occupation.employer : "") || (tainted(raw.position) ? "" : str(raw.position?.employer)) || prev?.position.employer || "self",
    },
    history: prev?.history ?? [],
    branches: [...invented, ...planned].slice(0, 8),
    firstRung: fr && str(fr.task) ? { who: str(fr.who), where: str(fr.where), task: str(fr.task, 400) } : null,
    seq,
  };
}

export function writeCareerDoc(world: World, c: Career) {
  world.write(
    "careers/current.md",
    `---\ntype: career\nname: ${c.title}\n---\n# ${c.title}\nNow: **${c.position.title}** (${c.position.employer}, ~${c.position.wage} cyc/day)\n## Done\n${c.history.map((h) => `- ${h}`).join("\n") || "-"}\n## Open directions\n${c.branches.map((b) => `- [${b.id}] ${b.direction} → ${b.title} (~${b.wage}/day): ${b.milestone}${b.fits ? ` (grows from: ${b.fits})` : ""}`).join("\n")}`,
  );
}

/** First plan, once the player's ambition is known. */
export async function planCareer(client: Pick<Anthropic, "messages">, world: World, state: GameState): Promise<Career | null> {
  const intro = "This is the START of their career: they're nobody. Include a first_rung in the ambition's own setting.";
  let c = toCareer(await ask(client, context(world, state, intro)), null, state);
  // no first rung (or it was dropped for touching the conspiracy): ask once more
  if (c && !rungFits(state, c.firstRung)) {
    const shape = arcShape(`${state.player.flags.ambition ?? ""} ${state.player.flags.creation_said ?? ""}`);
    const why = shape.manifold ? "It must happen INSIDE the Manifold (Kettle Commons, Builders' Row or a shard), hands-on building or a building gig." : shape.dark ? "It must be the crime itself: a theft with a mark, a collection, a run, a con, with a payout, and no mercy conditions." : "Give one, concrete, today.";
    const again = await ask(client, context(world, state, `${intro} Your last answer had no usable first_rung. ${why} Nothing to do with memory clinics or Halden-Ito.`)).then((r) => toCareer(r, null, state)).catch(() => null);
    if (again && (rungFits(state, again.firstRung) || !c.firstRung)) c = again;
  }
  if (c) writeCareerDoc(world, c);
  return c;
}

/** Re-plan after a milestone (or a big change of direction): new branches from where they actually are now. */
export async function replanCareer(client: Pick<Anthropic, "messages">, world: World, state: GameState, achieved: string): Promise<Career | null> {
  const prev = state.sim.career ?? null;
  const c = toCareer(await ask(client, context(world, state, `JUST ACHIEVED: ${achieved}. They now hold this new position. Propose fresh directions from HERE (first_rung null).`)), prev, state);
  if (c) {
    c.firstRung = null;
    writeCareerDoc(world, c);
  }
  return c;
}

/**
 * Apply an achieved branch immediately (position + history), without waiting
 * for the re-plan. Returns the branch, or null if the id doesn't match.
 */
export function achieve(state: GameState, branchIdOrText: string, world?: World): Branch | null {
  const c = state.sim.career;
  if (!c) return null;
  const raw = String(branchIdOrText ?? "").trim();
  const id = raw.replace(/^\[|\]$/g, "").trim().toLowerCase();
  // 1) exact id ("b2-1", "[b2-1]", "B2-1")
  let b = c.branches.find((x) => x.id.toLowerCase() === id);
  // 2) text: only an unambiguous match on a real label (>= 4 chars), longest label wins
  if (!b && !/^b\d+-x?\d+$/.test(id)) {
    const text = raw.toLowerCase();
    const hits = c.branches
      .map((x) => ({ x, label: [x.direction, x.title].map((l) => l.toLowerCase()).filter((l) => l.length >= 4 && text.includes(l)).sort((a, z) => z.length - a.length)[0] }))
      .filter((h) => h.label);
    hits.sort((a, z) => z.label!.length - a.label!.length);
    if (hits.length === 1 || (hits.length > 1 && hits[0].label!.length > hits[1].label!.length)) b = hits[0].x;
  }
  if (!b) return null;
  c.history.push(`${b.title}: ${b.milestone}`);
  c.position = { title: b.title, wage: b.wage || c.position.wage, employer: c.position.employer };
  c.branches = c.branches.filter((x) => x !== b);
  c.firstRung = null;
  if (world) writeCareerDoc(world, c);
  return b;
}
