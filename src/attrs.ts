/**
 * Attributes: the small, changing facts about people, places and objects that
 * the narration establishes and later turns must honour, kept in SQLite
 * (world.ts: attrs + attr_log) instead of only in prose.
 *
 *   Odette Pell   holding = the clinic tablet         (T2, ledger)
 *   Odette Pell   attitude_to_player = warming         (T5, ledger)
 *   player        injury = grazed palms                (T11, ledger)
 *   Wen's kitchen state = closed for the night         (T20, dm)
 *   obj:net-bag   location = Wen's counter; owner = player
 *
 * Writers: the DM's code (attr()) and the ledger (auditor), which records what
 * the narration showed, grounded in its words. Readers: the DM's scene context,
 * Jev before and after the turn, and the ledger itself (so it updates rather
 * than duplicates). Each change is logged with its turn, and rolls back with
 * the rest of a failed turn.
 */
import type { GameState } from "./state.js";
import type { World } from "./world.js";

/** Canonical keys (anything else is kept, normalised to snake_case). */
const KEY_ALIASES: Array<[RegExp, string]> = [
  [/^(holding|holds|carrying|carries|in_hand|in_(her|his|their)_hands?)$/, "holding"],
  [/^(wearing|wears|clothes|clothing|outfit|dressed_in)$/, "wearing"],
  [/^(injury|injuries|injured|wound|wounds|hurt|bruise|bruises)$/, "injury"],
  [/^(mood|attitude|feeling|attitude_to_player|feels_about_player|disposition)$/, "attitude_to_player"],
  [/^(location|where|whereabouts|place|position)$/, "location"],
  [/^(doing|activity|busy_with|task)$/, "doing"],
  [/^(owner|belongs_to|owned_by)$/, "owner"],
  [/^(state|status|condition)$/, "state"],
  [/^(owes|debt|owes_player)$/, "owes"],
  [/^(promised|promise|agreed)$/, "promised"],
  [/^(knows|learned|knows_about)$/, "knows"],
  [/^(appearance|looks|look)$/, "appearance"],
];
/** Keys that describe a moment, not a trait: shown with their age so stale ones read as stale. */
const TRANSIENT = new Set(["holding", "doing", "attitude_to_player"]);

export function normKey(raw: string): string {
  const k = String(raw ?? "").toLowerCase().trim().replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_+|_+$/g, "").slice(0, 32);
  for (const [re, to] of KEY_ALIASES) if (re.test(k)) return to;
  return k;
}

const slug = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 40);

/**
 * Resolve what the writer called the entity: "player"/"you"/the player's name;
 * an NPC's path, name or descriptor; a location's path or name; "obj:<thing>".
 * null when it can't be pinned down (never guess a different person).
 */
export function resolveEntity(world: World, state: GameState, raw: string): string | null {
  // forgiving about how the writer named it: "npcs/auntie-wen", "Ines Vale (player)", "'Odette'"
  let t = String(raw ?? "").trim().replace(/^["'`]|["'`]$/g, "");
  if (/\((player|you|me)\)\s*$/i.test(t)) return "player";
  t = t.replace(/\s*\([^)]*\)\s*$/, "").trim();
  if (/^(npcs|locations|orgs|items|factions)\/[^\s]+$/.test(t) && !/\.md$/.test(t)) t += ".md";
  if (!t) return null;
  const low = t.toLowerCase();
  if (/^(player|you|me|self|the player)$/.test(low) || (state.player.name && low === state.player.name.toLowerCase())) return "player";
  if (/^(obj|item|thing):/i.test(t)) {
    const s = slug(t.replace(/^\w+:/, ""));
    return s ? `obj:${s}` : null;
  }
  if (/\.md$/.test(t)) {
    try {
      const key = world.canon(t);
      return world.exists(key) ? key : null;
    } catch {
      return null;
    }
  }
  const people = Object.values(state.sim.people ?? {});
  // a bare slug: "auntie-wen" -> npcs/auntie-wen.md; "dov" or "odette-pell" -> the documented person whose name it spells
  if (/^[a-z0-9]+(-[a-z0-9]+)*$/.test(t)) {
    const doc = `npcs/${t}.md`;
    if (world.exists(doc)) return doc;
    const bySlug = people.filter((p) => slug(p.name) === t || slug(p.name).split("-")[0] === t);
    if (bySlug.length === 1) return bySlug[0].id;
  }
  const exact = people.filter((p) => p.name.toLowerCase() === low || p.descriptor.toLowerCase() === low || p.descriptor.toLowerCase() === `the ${low}`);
  if (exact.length === 1) return exact[0].id;
  const partial = people.filter((p) => p.name.toLowerCase().split(/\s+/).some((w) => w.length > 2 && w === low));
  if (partial.length === 1) return partial[0].id;
  if (low === "here" || low === "this place") return state.player.location;
  if (/^person:/i.test(t)) {
    const s2 = slug(t.replace(/^person:/i, ""));
    return s2 ? `person:${s2}` : null;
  }
  for (const f of world.ls("locations/")) {
    const body = world.read(f) ?? "";
    const name = /^name:\s*(.+)$/m.exec(body)?.[1]?.trim().toLowerCase();
    if (name && name === low) return f;
  }
  // a named extra without a document of their own (Dov, the line cook in Wen's location file): tracked lightly,
  // but only when the name is on the page here (this place's document or the last narration), so it's never a guess
  // (a bare slug like "dov" counts as the name "Dov")
  const asName = /^[a-z]+(-[a-z]+)?$/.test(t) ? t.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ") : t;
  if (/^\p{Lu}[\p{L}'-]+( \p{Lu}[\p{L}'-]+)?$/u.test(asName)) {
    const page = `${world.read(state.player.location) ?? ""}\n${state.recent.at(-1)?.dm ?? ""}`;
    if (new RegExp(`(?<![\\p{L}])${asName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}])`, "u").test(page)) return `person:${slug(asName)}`;
  }
  return null;
}

/** A location value ("Wen's kitchen", a path) resolved to a location document, if it is one. */
function asLocation(world: World, v: string): string | null {
  if (/^locations\/.+\.md$/.test(v)) return world.exists(world.canon(v)) ? world.canon(v) : null;
  const low = v.toLowerCase().trim();
  for (const f of world.ls("locations/")) {
    const name = /^name:\s*(.+)$/m.exec(world.read(f) ?? "")?.[1]?.trim().toLowerCase();
    if (name && (name === low || low.includes(name))) return f;
  }
  return null;
}

/**
 * Set an attribute. An NPC's location is the document's location: field (what
 * presence is computed from), so it is written through to the document.
 */
export function setAttribute(world: World, state: GameState, entityRaw: string, keyRaw: string, value: unknown, source: string): { entity: string; key: string; changed: boolean; note?: string } {
  const entity = resolveEntity(world, state, entityRaw);
  if (!entity) throw new Error(`attr: can't tell who or what "${String(entityRaw).slice(0, 60)}" is. Use "player", an npcs/ or locations/ path, a documented person's name, or obj:<thing>.`);
  const key = normKey(keyRaw);
  if (!key) throw new Error("attr: give a key, e.g. holding, wearing, injury, attitude_to_player, location, state, owner");
  const v = value === null || value === undefined ? null : String(value).replace(/\s+/g, " ").trim().slice(0, 200);
  if (entity === "player" && key === "location") return { entity, key, changed: false, note: "the player's location changes only through move(); nothing recorded" };
  if (entity.startsWith("npcs/") && key === "location" && v) {
    const loc = asLocation(world, v);
    if (loc) {
      const body = world.read(entity) ?? "";
      if (/^location:.*$/m.test(body)) world.write(entity, body.replace(/^location:.*$/m, `location: ${loc}`));
      else world.write(entity, body.replace(/^---\n/, `---\nlocation: ${loc}\n`));
      const p = state.sim.people?.[entity];
      if (p) p.location = loc;
    }
  }
  if (entity.startsWith("person:") && !world.getAttrs(entity).some((x) => x.key === "location") && key !== "location") world.setAttr(entity, "location", state.player.location, state.turn, source);
  if ((entity.startsWith("obj:") || entity.startsWith("person:")) && key === "location" && v) {
    // objects and named extras live somewhere the scene can find them: a place document, plus the exact spot
    const loc = asLocation(world, v) ?? state.player.location;
    const spot = loc === v ? null : v;
    world.setAttr(entity, "spot", spot, state.turn, source);
    const changed = world.setAttr(entity, key, loc, state.turn, source);
    return { entity, key, changed };
  }
  const changed = world.setAttr(entity, key, v, state.turn, source);
  return { entity, key, changed };
}

/** One line per entity: "label: key=value (Tn); ..." */
function line(world: World, state: GameState, entity: string, label: string): string | null {
  const a = world.getAttrs(entity);
  if (!a.length) return null;
  const parts = a.slice(0, 10).map((x) => `${x.key}=${x.value.slice(0, 120)}${TRANSIENT.has(x.key) && state.turn - x.turn >= 3 ? ` (since T${x.turn}; may be stale)` : ` (T${x.turn})`}`);
  return `- ${label}: ${parts.join("; ")}`;
}

/** What is tracked about everything in the player's scene: them, this place, the people here, objects here. */
export function sceneAttrs(world: World, state: GameState, maxChars = 3000): string {
  const here = state.player.location;
  const out: string[] = [];
  const add = (l: string | null) => l && out.push(l);
  try {
    add(line(world, state, "player", `${state.player.name || "player"} (player)`));
    add(line(world, state, here, `this place (${here})`));
    for (const p of Object.values(state.sim.people ?? {})) if (p.location === here && !p.dead) add(line(world, state, p.id, `${p.name}${p.known ? "" : ` ("${p.descriptor}")`}`));
    for (const e of world.entitiesWhere("location", here)) if (e.startsWith("obj:") || e.startsWith("person:")) add(line(world, state, e, e));
  } catch {
    return "";
  }
  const text = out.join("\n");
  return text.length > maxChars ? text.slice(0, maxChars) + "…" : text;
}
