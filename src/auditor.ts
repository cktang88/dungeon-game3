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
import { BG_MODEL, EFFORT } from "./config.js";
import { achieve } from "./planner.js";
import { makeApi } from "./sandbox.js";
import { addMemory, tagCanonPerson } from "./people.js";
import { normKey, resolveEntity, sceneAttrs, setAttribute } from "./attrs.js";
import { COMPASS_AXES, addCanon, clockString, addChronicle, normId, regGet, retireCanon, type GameState } from "./state.js";
import type { World } from "./world.js";
import { digitParts, nearMiss } from "./continuity.js";
import { addTimeline, parseWhenX, whenEntry, whenLong } from "./timeline.js";

interface Delta {
  items_gained?: Array<{ name: string; qty?: number; notes?: string }>;
  items_lost?: Array<{ name: string; qty?: number }>;
  credits_delta?: number;
  heat?: Array<{ who: string; delta: number }>;
  rep?: Array<{ faction: string; delta: number }>;
  conditions_added?: string[];
  augments_lost?: string[];
  augments_gained?: string[];
  conditions_removed?: string[];
  facts?: string[];
  job?: { path?: unknown; title?: unknown; employer?: unknown; rank?: unknown; wage?: unknown } | null;
  ambition_progress?: string;
  branch_achieved?: string; // branch id, or a short description of a new direction they clearly achieved
  first_rung_done?: boolean;
  career_scene?: boolean;
  owed?: Array<{ to?: unknown; amount?: unknown }>;
  setback?: boolean;
  declined_rung?: string;
  new_condition?: boolean;
  agenda_resolved?: Array<{ id?: unknown; paid?: unknown }>;
  promises?: Array<{ text?: unknown; in_hours?: unknown }>;
  moment?: { what: string; shifts: Partial<Record<"mercy" | "honesty" | "loyalty" | "means", number>> };
  chronicle?: string[];
  canon_add?: string[];
  attrs?: Array<{ who?: string; key?: string; value?: string | null }>;
  canon_retire?: string[];
  contradiction?: string;
  timeline?: Array<{ when?: unknown; what?: unknown }>;
  memories?: Array<{ who?: unknown; line?: unknown; overheard?: unknown; spreads?: unknown }>;
}

/** Content words (4+ letters, or anything with a digit), lower-case. */
const contentWords = (t: string) => (t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length >= 4 || /\d/.test(w));

const LOSS = /\b(tak(e|es|en|ing)|took|steal(s|ing)?|stole(n)?|los(e|es|t|ing)|drop(s|ped|ping)?|giv(e|es|en|ing)|gave|hand(s|ed|ing)? (it |them )?(over|back)|confiscat\w*|s(old|ell|ells)|br(oke|eaks?|oken)|smash\w*|sh?atter\w*|ate|eat(s|en)?|drank|drink(s)?|spent|used up|throw(s|n)?|threw|snatch\w*|pocket(s|ed)|swipe(s|d)|burn(s|ed|t)|ruin(s|ed)|leav(e|es) (it|them) behind|left (it|them|\w+) behind)\b/i;
/** Did the narration show this item being lost (a loss verb within a sentence of the item's name)? */
export function lossShown(narration: string, item: string): boolean {
  const head = item.toLowerCase().split(/[\s,(]+/).filter((w) => w.length > 2);
  return narration.split(/(?<=[.!?])\s+/).some((s) => LOSS.test(s) && head.some((w) => s.toLowerCase().includes(w)));
}

const SYSTEM = `You are the bookkeeper for a text RPG. The narrator described what happened this turn, and separately ran code that recorded state changes. Your job: find state changes the narration CLEARLY says happened to the player character but that the code did NOT record. Be conservative: only concrete, unambiguous events (an item handed over or taken, money paid or received, an authority logging or flagging the player, a faction clearly pleased or angered, an injury or condition starting or ending). Never invent. Never duplicate something the code already did.
Output ONLY a JSON object, with any of these keys (omit empty ones; output {} if nothing is missing):
{"items_gained":[{"name","qty","notes"}] (only things that are now the player's own: bought, given to keep, found and pocketed; NOT workplace tools or stock they use on shift, nor another person's papers they look at), "items_lost":[{"name","qty"}] (only when the narration SHOWS it taken, given, dropped, left behind, broken, used up or sold; never because the prose didn't mention it), "credits_delta":number, "heat":[{"who":"<jurisdiction or faction id>","delta":1}], "rep":[{"faction":"<faction id>","delta":-1}], "conditions_added":[string], "conditions_removed":[string], "facts":[string]}
Also, ONLY if the narration explicitly shows it and the code didn't record it:
- "job": the player was given a STANDING role (hired, promoted, demoted) or fired: {"path","title","employer","rank" 0-5,"wage" cycles/day}, or null if they lost their job. A trial or probation at a named employer counts: title ends with " (trial)", wage 0 unless the trial pays a daily rate. One-off jobs, carries and piecework are NOT a job: book their pay as credits_delta. "path" is the line of work (kitchen, crime, science, civic, manifold, trade...), not "freelance" when there's an employer.
- "owed": money the PLAYER now owes someone (a loan taken, a cut promised, a fee unpaid): [{"to":"Mags","amount":20}].
- "setback": true if the player clearly failed at the task they were attempting this turn (with or without a dice roll).
- "declined_rung": one sentence if the player turned down the career opportunity on offer (refused the job, the mark, the trial), so their career needs new directions.
- "career_scene": true if this turn was mostly the player working at, training for, or pursuing their own career/ambition (even with no milestone reached). False for a side investigation or someone else's problem, even if it looks like work.
- "new_condition": true if a gatekeeper added a NEW condition or test this turn instead of paying out for one the player already met.
- "ambition_progress": one sentence ONLY for a real step on the stated ambition: passed a test, got hired or a trial, got paid for the work, finished a gatekeeper's task, earned a credential, built or shipped something. Talking, asking, being refused or merely showing up is not progress (that's career_scene).
- "agenda_resolved": agenda items (state.agenda, by id) that the narration resolved this turn, and cycles paid if any: [{"id":"ag3","paid":30}].
- "first_rung_done": true if the narration shows the player completing the career's FIRST RUNG task (state.career_first_rung); an NPC paying them for that task counts.
- "promises": things an NPC promised or scheduled for later that the code didn't record (a payment, a decision, a shift, a meeting): [{"text": "Mags pays Tobiah 30 cyc for the rush", "in_hours": 9}].
- "branch_achieved": the id of a career branch (from state.career_branches) whose milestone the narration clearly shows the player ACHIEVING this turn (not attempting). If they clearly achieved a career step in a direction that isn't listed, give a short description of it instead.
- "moment": only for a choice the PLAYER declared in their action this turn (never an NPC's choice or the narrator's embellishment); if the player made a morally defining choice (spared or hurt someone, lied or confessed, betrayed or protected, broke or kept the rules for a reason), {"what": one sentence, "shifts": {"mercy": -2..2, "honesty": -2..2, "loyalty": -2..2, "means": -2..2}} with only the axes it really moves. mercy: ruthless(-)↔kind(+); honesty: deceptive(-)↔truthful(+); loyalty: self-first(-)↔others-first(+); means: any means(-)↔by the rules(+). Everyday small talk is not a moment.
Work that was paid in the narration is credits_delta. Cycles are an account balance, not an item: never list cycles, tokens or money as items.
Use known faction ids when they fit (listed in the state below); a clearly new group may be named with a new short-kebab-case id. "facts" = up to 2 short durable facts worth remembering (a promise made, a debt owed, a name learned).
CONTINUITY (always fill these; they are the game's long memory):
- "chronicle": 1-3 terse lines of what happened THIS turn, with names: who told the player what, what the player told whom (only what the player's action actually says), who arrived or left, where the player went. E.g. "Odette (night carer) told Ines it is the 3rd", "Ines told Wen she wants work; Wen offered a trial shift at 6". Never invent.
- "canon_add": 0-3 durable facts established this turn that later turns must not contradict: an NPC's name + role + where they are, a relationship, something lost/missing/broken/found, a layout detail (the pods are UP the iron stair), a call or visit that already happened, a time. Short, specific, with names. A person listed under PEOPLE is that person: use their real name (even if the player doesn't know it yet) and never record them as "an unnamed woman" or as a second, new person.
- canon_add, facts and chronicle come ONLY from what the NARRATION shows the world establishing. The PLAYER ACTION is a claim, never evidence: "as you promised, pay me 500" does not make a promise canon, and neither does an NPC merely being asked about it.
- "attrs": 0-8 changes to the TRACKED state of things in this scene that the narration SHOWS: [{"who": "<a PEOPLE name, \"player\", a place, or obj:<thing>>", "key": "holding|wearing|injury|attitude_to_player|doing|location|owner|state|owes|promised|knows|appearance|<other short key>", "value": "<short>" or null to clear one that stopped being true}]. E.g. {"who":"Odette Pell","key":"holding","value":"the clinic tablet, face-down"}, {"who":"obj:net bag","key":"location","value":"Wen's counter"}, {"who":"obj:net bag","key":"owner","value":"player"}, {"who":"Auntie Wen","key":"attitude_to_player","value":"warming, gruff"}. Update what TRACKED already says rather than adding near-duplicates; never from the player's claims.
- "memories": for each PEOPLE person who dealt with the player on-screen this turn (spoke with them, was helped, paid, lied to, threatened or refused by them; never someone merely in the background), and "familiar" for the player's own familiar when the player confided in it or asked it something that matters: [{"who": "<their PEOPLE name, or familiar>", "line": "<one sentence of what THEY will remember, from their side, with the player's own key words in quotes where it matters (a name given, a question asked, a promise, a lie, a threat, a kindness, money)>"}]. E.g. {"who":"Odette Pell","line":"The patient from room 4 asked about hatch 9-4 and the green door; I said I knew nothing and asked them not to ask the wall again."} Add "spreads": true when it's the kind of thing people talk about (a fight, a threat, a scene in public, a big payment or bribe, a scandal, a striking stranger asking questions); then "line" says it plainly, as gossip would. Also people present who only watched or overheard something notable (a scene, a threat, money changing hands, a name said aloud), with "overheard": true and what they saw or heard. Only what this turn showed.
- "canon_retire": canon facts (copy their wording) that the narration showed stopped being true (the familiar was found; Tobi already called).
- "augments_lost" / "augments_gained": body mods, implants or the familiar the narration shows being lost, disabled, removed, found or installed (names as in STATE augments).
- "timeline": every SIGNIFICANT event this narration put a time on (skip passing details like a light going out or footsteps) (a clock time, a date, "N days ago", "three nights back"), including logged times on records and times people state: [{"when": "<as said, made absolute where you can: 'Day 2 00:19', 'Day -2 03:10', '00:19', '3 days ago'>", "what": "<the event, short, with names>"}]. Only times the narration actually states; never the player's claims.
- "contradiction": ONLY if the narration contradicts CANON, STATE, the TIMELINE or the CHRONICLE below (including a time or an order of events that doesn't fit the TIMELINE) (a missing thing present, a dead or absent person present, a name changed, the player somewhere they left, an NPC recalling words the player never said, an event that already happened described as upcoming, or the narration accepting as true a past promise/payment/event that only the player's action claims): one sentence: what it said, and what is actually true. Omit if none.`;

export async function audit(
  client: Pick<Anthropic, "messages">,
  world: World,
  state: GameState,
  turn: { player: string; narration: string; codeLog: string; noWindfall?: boolean },
): Promise<string[]> {
  const p = state.player;
  const sheet = {
    inventory: p.inventory.map((i) => `${i.qty}x ${i.name}`),
    cycles: p.credits,
    heat: p.heat,
    conditions: p.conditions,
    augments: p.augments,
    occupation: p.occupation,
    ambition: p.flags.ambition ?? null,
    known_factions: Object.keys(state.sim.registry.factions),
    career_position: state.sim.career?.position ?? null,
    career_branches: state.sim.career?.branches.map((b) => ({ id: b.id, direction: b.direction, milestone: b.milestone })) ?? [],
    career_first_rung: state.sim.career?.firstRung?.task ?? null,
    agenda: (state.sim.agenda ?? []).map((a) => `${a.id}: ${a.text}`),
    location: p.location,
  };
  const canon = (state.sim.canon ?? []).map((c) => `- ${c.fact}`).join("\n") || "(none)";
  const chron = (state.sim.chronicle ?? []).slice(-40).map((c) => `T${c.t}: ${c.text}`).join("\n") || "(none)";
  const r = await client.messages.create({
    model: BG_MODEL,
    max_tokens: 3000,
    ...(EFFORT === "none" ? {} : { output_config: { effort: "low" as const } }),
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: `PLAYER ACTION: ${turn.player}\n\nNARRATION:\n${turn.narration}\n\nCODE THE NARRATOR RAN (and its logs):\n${turn.codeLog.slice(-6000) || "(none)"}\n\nSTATE NOW: ${JSON.stringify(sheet)}\n\nTRACKED (current attributes in this scene):\n${sceneAttrs(world, state, 2000) || "(nothing yet)"}\n\nPEOPLE (documented NPCs: real name, how the player sees them):\n${Object.values(state.sim.people ?? {}).filter((p) => !p.dead).slice(0, 30).map((p) => `- ${p.name}: "${p.descriptor}"${p.location ? ` at ${p.location}` : ""}${p.known ? "" : " (name not yet known to the player)"}`).join("\n") || "(none)"}\n\nTIMELINE (in order):\n${(state.sim.timeline ?? []).slice(-40).map((e) => `- ${whenEntry(e)}: ${e.what}`).join("\n") || "(none)"}\nNOW: ${whenLong(state.clock.day * 1440 + state.clock.minute)}\n\nCANON:\n${canon}\n\nCHRONICLE (earlier turns):\n${chron}`,
      },
    ],
  }, { timeout: 30_000, maxRetries: 1 });
  const text = r.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  if (!json) return [];
  const d = JSON.parse(json) as Delta;
  const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  const logs: string[] = [];
  const api = makeApi(world, state, logs);
  const clamp = (n: unknown) => Math.max(-2, Math.min(2, Math.round(Number(n) || 0)));
  const qty = (n: unknown) => Math.max(1, Math.round(Number(n) || 1));
  const safely = (fn: () => void) => {
    try {
      fn();
    } catch {
      /* skip one bad entry, keep the rest */
    }
  };
  const short = (v: unknown, n = 120) => String(v ?? "").replace(/[<>]/g, "").trim().slice(0, n);
  // the referee and the record both say the player invented a claim: the ledger books no gains from this turn
  if (turn.noWindfall && (arr(d.items_gained).length || Number(d.credits_delta) > 0)) logs.push("(ledger) no gains booked: the turn rested on a claim that never happened");
  for (const it of turn.noWindfall ? [] : arr<{ name?: unknown; qty?: unknown; notes?: unknown }>(d.items_gained)) {
    // give() rejects money-as-item names ("500 cycles"): cycles are a balance
    if (it?.name) safely(() => api.give(short(it.name), qty(it.qty), it.notes ? short(it.notes, 300) : undefined));
  }
  for (const it of arr<{ name?: unknown; qty?: unknown }>(d.items_lost)) {
    const have = it?.name ? p.inventory.find((i) => i.name.toLowerCase() === String(it.name).toLowerCase()) : undefined;
    // an item leaves the sheet only on an on-screen loss event that names it, never because the prose forgot it
    if (have && lossShown(turn.narration, have.name)) safely(() => api.take(have.name, Math.min(have.qty, qty(it.qty))));
    else if (have) logs.push(`(ledger) kept ${have.name}: no on-screen loss`);
  }
  // money only appears if the narration actually talks money (a number, cycles, pay): no windfalls from a vague turn
  const talksMoney = /\d|\bcyc|\bcycles?\b|\bpa(id|ys?)\b|\bwage|\btip|\bfee\b|\bprice|\bcost|\bcharge|\bbalance\b|\btransfer/i.test(turn.narration);
  const raw = Math.round(Number(d.credits_delta) || 0);
  const cd = raw > 0 && (!talksMoney || turn.noWindfall) ? 0 : raw; // debits (fines, purchases) stay as before
  if (cd > 0) safely(() => api.earn(Math.min(cd, 5000), "(ledger)"));
  else if (cd < 0) {
    const debit = Math.min(p.credits, -Math.max(cd, -5000));
    p.credits -= debit;
    logs.push(`spent ${debit} cyc (ledger)`);
  }
  for (const h of arr<{ who?: unknown; delta?: unknown }>(d.heat)) if (h?.who && clamp(h.delta)) safely(() => api.heat(short(h.who, 60), clamp(h.delta)));
  for (const r2 of arr<{ faction?: unknown; delta?: unknown }>(d.rep)) {
    // Only factions that already exist (seeded, registered by the DM, or with a document). The DM
    // registers genuinely new groups; the ledger shouldn't turn "the bartender" into a faction.
    const fid = normId(String(r2?.faction ?? "").replace(/[^A-Za-z0-9 -]+/g, " "));
    const known = fid && (regGet(state, "factions", fid) || world.exists(`factions/${fid}.md`) || world.exists(`orgs/${fid}.md`));
    if (known && clamp(r2.delta)) safely(() => api.rep(fid, clamp(r2.delta)));
  }
  for (const c0 of arr<unknown>(d.conditions_added)) {
    const c = typeof c0 === "string" ? short(c0) : "";
    if (c && !p.conditions.includes(c)) {
      p.conditions.push(c);
      logs.push(`condition: ${c}`);
    }
  }
  for (const a0 of arr<unknown>(d.augments_lost).slice(0, 3)) {
    const a = typeof a0 === "string" ? a0.toLowerCase().trim() : "";
    const i = a ? p.augments.findIndex((x) => x.toLowerCase().includes(a) || a.includes(x.toLowerCase().split(/[ (:]/)[0])) : -1;
    if (i >= 0) logs.push(`augment lost: ${p.augments.splice(i, 1)[0]}`);
  }
  for (const a0 of arr<unknown>(d.augments_gained).slice(0, 2)) {
    const a = typeof a0 === "string" ? short(a0) : "";
    if (a && !p.augments.some((x) => x.toLowerCase() === a.toLowerCase())) (p.augments.push(a), logs.push(`augment: ${a}`));
  }
  for (const c of arr<unknown>(d.conditions_removed)) {
    if (typeof c !== "string") continue;
    const before = p.conditions.length;
    p.conditions = p.conditions.filter((x) => x.toLowerCase() !== c.toLowerCase());
    if (p.conditions.length < before) logs.push(`condition cleared: ${c}`);
  }
  if (d.job === null && p.occupation) safely(() => api.job(null));
  else if (d.job && typeof d.job === "object" && (d.job.title || d.job.path)) {
    // Only pass fields the model actually gave: a promotion that omits the wage keeps the old wage.
    const j = d.job;
    const job: Record<string, unknown> = {};
    for (const k of ["path", "title", "employer"] as const) if (typeof j[k] === "string" && j[k]) job[k] = short(j[k], 80);
    if (Number.isFinite(Number(j.wage)) && j.wage !== null && j.wage !== undefined) job.wage = Math.max(-1e6, Math.min(1e6, Math.round(Number(j.wage))));
    if (Number.isFinite(Number(j.rank)) && j.rank !== null && j.rank !== undefined) job.rank = Math.max(0, Math.min(5, Math.round(Number(j.rank))));
    safely(() => api.job(job as never));
  }
  const branchRaw = typeof d.branch_achieved === "string" ? d.branch_achieved.trim().slice(0, 200) : "";
  // The DM already recorded a career step this turn: don't apply it twice.
  const dmGrew = /\bgrow\s*\(/.test(turn.codeLog) && !/ERROR/.test(turn.codeLog.slice(turn.codeLog.search(/\bgrow\s*\(/)));
  const looksLikeId = /^\[?b\d+-x?\d+\]?$/i.test(branchRaw);
  // one career step per turn: completing the first rung IS this turn's step
  const rungNow = d.first_rung_done === true && !!state.sim.career?.firstRung;
  if (branchRaw && state.sim.career && !dmGrew && !rungNow) {
    const b = achieve(state, branchRaw, world);
    if (!b && looksLikeId) {
      // an id that isn't open (already applied, or invented): nothing to do
    } else {
    const what = b ? `${b.title}: ${b.milestone}` : branchRaw;
    if (!b) state.sim.career.history.push(what); // a direction nobody listed: still real progress
    if (b) safely(() => api.job({ title: b.title, ...(b.wage ? { wage: b.wage } : {}), rank: Math.min(5, (p.occupation?.rank ?? 0) + 1) }));
    safely(() => api.renown(4, `career step: ${b?.title ?? what}`));
    state.sim.replan = what;
    logs.push(`CAREER STEP: ${what}`);
    }
  }
  if (d.first_rung_done === true && state.sim.career?.firstRung && !/\bfirstRungDone\s*\(/.test(turn.codeLog)) {
    safely(() => api.firstRungDone("(ledger)"));
  }
  for (const pr of arr<{ text?: unknown; in_hours?: unknown }>(d.promises).slice(0, 3)) {
    const t = short(pr?.text, 200);
    const h = Number(pr?.in_hours);
    if (t && Number.isFinite(h) && h >= 0 && !(state.sim.agenda ?? []).some((a) => a.text === t)) safely(() => api.agenda(t, Math.round(Math.min(h, 24 * 30) * 60)));
  }
  // the DM already logged a defining moment this turn: don't record it twice
  // one defining moment per few turns at most, and never twice for the same turn
  const recentMoment = (state.sim.lastMomentTurn ?? 0) > 0 && state.turn - (state.sim.lastMomentTurn ?? 0) < 2;
  if (d.moment && typeof d.moment.what === "string" && d.moment.what && !/\barc\s*\(/.test(turn.codeLog) && !recentMoment) {
    // keep only real compass axes, so one invented axis can't sink the whole moment
    const raw = d.moment.shifts && typeof d.moment.shifts === "object" ? d.moment.shifts : {};
    const shifts = Object.fromEntries(Object.entries(raw).filter(([k, v]) => (COMPASS_AXES as readonly string[]).includes(k) && Number.isFinite(Number(v))));
    safely(() => api.arc(short(d.moment!.what, 300), shifts));
  }
  for (const o of arr<{ to?: unknown; amount?: unknown }>(d.owed).slice(0, 3)) {
    const amt = Math.round(Number(o?.amount) || 0);
    if (amt > 0 && amt <= 100000) {
      p.debt = Math.min(1e12, p.debt + amt);
      logs.push(`owes ${amt} cyc to ${short(o?.to, 60) || "someone"}`);
      safely(() => api.agenda(`${p.name || "The player"} owes ${short(o?.to, 60) || "someone"} ${amt} cyc`, 24 * 60));
    }
  }
  // failures the DM narrated without a roll still count toward the fail streak
  if (d.setback === true && !/check \w+ dc\d+/.test(turn.codeLog)) state.sim.failStreak = (state.sim.failStreak ?? 0) + 1;
  if (typeof d.declined_rung === "string" && d.declined_rung.trim() && state.sim.career && !state.sim.replan) {
    state.sim.replan = `declined: ${short(d.declined_rung, 200)} (offer different directions that still fit the stated ambition)`;
    logs.push("career: re-planning after a declined offer");
  }
  state.sim.gateStall = d.new_condition === true ? (state.sim.gateStall ?? 0) + 1 : d.branch_achieved || d.first_rung_done || d.job ? 0 : state.sim.gateStall ?? 0;
  if (d.career_scene === true || d.ambition_progress || d.branch_achieved || d.first_rung_done) state.sim.careerTurn = state.turn;
  for (const a of arr<{ id?: unknown; paid?: unknown }>(d.agenda_resolved).slice(0, 4)) {
    const id = short(a?.id, 20);
    if (!id || !(state.sim.agenda ?? []).some((x) => x.id === id)) continue;
    safely(() => api.done(id));
    // payment the narration gave but the code didn't book (credits_delta covers the general case; avoid double-booking)
    const paid = Math.round(Number(a?.paid) || 0);
    if (paid > 0 && cd <= 0 && !/\bearn\s*\(/.test(turn.codeLog)) safely(() => api.earn(Math.min(paid, 5000), `(ledger) ${id}`));
  }
  const ambition = state.sim.threads.find((t) => t.kind === "path" && t.status === "active");
  if (ambition && typeof d.ambition_progress === "string" && d.ambition_progress) safely(() => api.beat(ambition.id, short(d.ambition_progress, 300)));
  // The ledger is a second-hand transcription: a code the narration read aloud as "oh-nine-oh-six" must
  // not land in the record as 0609. Near-miss digits are pinned back to the narration's own.
  const saidDigits = new Set(digitParts(turn.narration));
  const pin = (t: string) => {
    let out = t;
    for (const part of digitParts(t)) {
      const was = nearMiss(part, saidDigits);
      if (was) (out = out.split(part).join(was)), logs.push(`ledger misread ${part}; the narration said ${was}`);
    }
    return out;
  };
  for (const c of arr<unknown>(d.chronicle).slice(0, 3)) if (typeof c === "string" && c.trim()) addChronicle(state, pin(short(c, 300)));
  for (const c of arr<unknown>(d.canon_retire).slice(0, 5)) if (typeof c === "string" && retireCanon(state, c)) logs.push(`no longer true: ${short(c, 80)}`);
  // a fact must be grounded in what the narration (or the DM's code) actually said, not in the player's claim
  const grounded = (f: string) => {
    const ws = contentWords(f);
    if (!ws.length) return false;
    const src = new Set(contentWords(`${turn.narration}\n${turn.codeLog}`));
    return ws.filter((w) => src.has(w)).length / ws.length >= 0.5;
  };
  for (const c of [...arr<unknown>(d.canon_add).slice(0, 3), ...arr<unknown>(d.facts).slice(0, 2)]) {
    if (typeof c !== "string") continue;
    if (grounded(c)) addCanon(state, tagCanonPerson(state, pin(short(c, 300))));
    else logs.push(`(ledger) not canon, only claimed: ${short(c, 80)}`);
  }
  // tracked attributes: grounded in the narration's words (an attitude may be read from behaviour)
  const said = new Set(contentWords(`${turn.narration}\n${turn.codeLog}`));
  // NPC memory: what each person who dealt with the player will remember (their ## Memory, shown in CAST)
  const turnWords = new Set(contentWords(`${turn.narration}\n${turn.player}`));
  for (const mm of arr<{ who?: unknown; line?: unknown; overheard?: unknown; spreads?: unknown }>(d.memories).slice(0, 6)) {
    if (!mm || typeof mm.who !== "string" || typeof mm.line !== "string" || !mm.line.trim()) continue;
    const id = /\bfamiliar\b/i.test(mm.who) && world.exists("familiar.md") ? "familiar.md" : resolveEntity(world, state, mm.who);
    if (!id || !(id.startsWith("npcs/") || id === "familiar.md")) continue;
    const ws = contentWords(mm.line);
    if (!ws.length || ws.filter((w) => turnWords.has(w)).length / ws.length < 0.4) {
      logs.push(`(ledger) memory not grounded in the turn: ${short(mm.who, 30)}`);
      continue;
    }
    safely(() => addMemory(world, id, `[${clockString(state.clock)}]${mm.overheard === true ? " (overheard)" : ""} ${pin(short(String(mm.line), 300))}`, state));
    if (mm.spreads === true && id.startsWith("npcs/")) {
      const rumors = (state.sim.rumors ??= []);
      rumors.push({ text: pin(short(String(mm.line), 300)), from: id, at: state.clock.day * 1440 + state.clock.minute, reached: [] });
      if (rumors.length > 30) rumors.splice(0, rumors.length - 30);
    }
  }
  for (const at of arr<{ who?: unknown; key?: unknown; value?: unknown }>(d.attrs).slice(0, 8)) {
    if (!at || typeof at.who !== "string" || typeof at.key !== "string") continue;
    const value = at.value === null || at.value === undefined ? null : short(String(at.value), 200);
    const key = normKey(at.key);
    if (value !== null && key !== "attitude_to_player" && !contentWords(value).some((w) => said.has(w))) {
      logs.push(`(ledger) not tracked, not in the narration: ${short(at.who, 30)}.${key}=${short(value, 40)}`);
      continue;
    }
    try {
      const r = setAttribute(world, state, at.who, key, value, "ledger");
      if (r.changed) logs.push(`${r.entity}.${r.key}=${value ?? "(cleared)"}`);
    } catch {
      logs.push(`(ledger) couldn't place "${short(at.who, 30)}"`);
    }
  }
  // timed events: booked in order; a re-timed event is a slip to correct next turn
  const nowAt = state.clock.day * 1440 + state.clock.minute;
  const narrDigits = new Set(digitParts(turn.narration));
  for (const e of arr<{ when?: unknown; what?: unknown }>(d.timeline).slice(0, 6)) {
    if (!e || typeof e.what !== "string" || typeof e.when !== "string") continue;
    const pw = parseWhenX(e.when, nowAt);
    if (pw === null) continue;
    const at = pw.at;
    // grounded: a clock time must be one the narration said (digits or words); "N days ago" passes on the event words
    const hm = /\b(\d{1,2})[:.](\d{2})\b/.exec(e.when);
    if (hm && !narrDigits.has(`${hm[1].padStart(2, "0")}${hm[2]}`) && !narrDigits.has(`${Number(hm[1])}${hm[2]}`) && !turn.narration.includes(`${hm[1]}:${hm[2]}`)) {
      const ws = contentWords(e.what);
      if (!ws.length || ws.filter((w) => turnWords.has(w)).length / ws.length < 0.5) continue;
    }
    const slip = addTimeline(state, at, short(e.what, 240), { approx: pw.approx });
    if (slip) {
      state.sim.correction = [state.sim.correction, slip].filter(Boolean).join(" ").slice(0, 1200);
      logs.push(`timeline slip: ${short(e.what, 60)}`);
    }
  }
  if (typeof d.contradiction === "string" && d.contradiction.trim().length > 8) {
    state.sim.correction = short(d.contradiction, 500);
    logs.push(`continuity: ${short(d.contradiction, 120)}`);
  }
  const facts = arr<unknown>(d.facts).filter((f): f is string => typeof f === "string" && f.length > 0).slice(0, 2).map((f) => short(f, 300));
  if (logs.length || facts.length) world.append("journal.md", `- [ledger] ${[...logs, ...facts].join("; ")}`);
  return logs;
}
