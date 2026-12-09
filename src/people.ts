/**
 * People: the engine's registry of every documented NPC, and what the PLAYER
 * knows about each of them.
 *
 * The world documents (npcs/*.md) hold the truth: a person's real name, where
 * they are, whether they're alive. The registry adds the player's side, which
 * the model kept getting wrong:
 *
 *  - known:   has the player heard this name on the page? Until they have, the
 *             narrator may only use the person's descriptor ("the night carer").
 *             Enforced as the text streams (NameGate), not just asked for.
 *  - met:     has this person met the player on-screen (or in their backstory,
 *             `knows_player:` in the document)? Stops "Oh, it's you, extra egg"
 *             one turn and "never seen you" the next.
 *  - one person, one entry: a second document for someone who already has one
 *             is refused at write time (sameAs), and canon lines about "an
 *             unnamed woman" are tied to the documented person they describe.
 */
import type { GameState } from "./state.js";
import type { World } from "./world.js";
import { whenLong } from "./timeline.js";
import { record } from "./story.js";

export interface Person {
  /** the NPC document, e.g. npcs/odette-pell.md */
  id: string;
  name: string;
  /** how the player sees them before they know the name ("the night carer") */
  descriptor: string;
  known: boolean;
  knownTurn?: number;
  met: boolean;
  metTurn?: number;
  /** backstory relationship, from the document's knows_player: field */
  knowsPlayer?: string;
  location?: string;
  dead?: boolean;
}

const fm = (raw: string, key: string) => {
  const block = /^---\n([\s\S]*?)\n---/.exec(raw)?.[1] ?? "";
  const m = new RegExp(`^${key}:\\s*(.*)$`, "m").exec(block);
  return (m?.[1] ?? "").replace(/\s+#.*$/, "").replace(/^["']|["']$/g, "").trim();
};

const HONORIFIC = /^(dr|mr|mrs|ms|mx|auntie|aunty|uncle|sister|brother|father|mother|grandma|grandpa|old|captain|chief|saint|madam|sir)\.?$/i;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** How the narrator may refer to someone whose name the player hasn't heard. */
export function descriptorOf(raw: string): string {
  // front matter, or a bare "descriptor:" line in a document written without front matter
  const d = fm(raw, "descriptor") || /^descriptor:\s*(.+)$/im.exec(raw)?.[1]?.trim() || "";
  if (d) {
    const first = d.split(/(?<=[.;])\s/)[0].replace(/[.;]$/, ""); // "a woman in a knit cap. Name not yet given." -> the first sentence
    if (first.length <= 60) return first;
    // "a woman in a faded knit cap sweeping resin dust off..." -> "a woman in a faded knit cap"
    const m = /^(\S+(?:\s+\S+){2,}?)\s+(?:who|that|which|\p{L}+ing)\b/u.exec(first);
    return (m && m[1].length <= 60 ? m[1] : first.slice(0, 60).replace(/\s+\S*$/, "")).replace(/,$/, "");
  }
  const role = fm(raw, "role") || fm(raw, "occupation");
  if (role) return `the ${role.toLowerCase().replace(/^(the|a|an)\s+/, "").slice(0, 40)}`;
  // first clause of the description, if it's a short noun phrase ("Pawnbroker.", "Clinic director.")
  const body = raw.replace(/^---\n[\s\S]*?\n---\n?/, "").replace(/^#.*$/m, "").replace(/^\w[\w ]{0,20}:.*$/gm, "").trim(); // skip "key: value" lines
  const clause = /^([^.,;:\n]{2,40})[.,;:]/.exec(body)?.[1]?.trim() ?? "";
  const words = clause.split(/\s+/);
  if (clause && words.length <= 4 && !/\b(is|was|has|owns|runs|keeps|works|lives|sells)\b/i.test(clause)) return `the ${clause.toLowerCase()}`;
  return "the stranger";
}

/** Every way the name can appear: full, without honorific, honorific + surname, first, last. Longest first. */
export function nameForms(name: string): string[] {
  const parts = name.split(/\s+/).filter(Boolean);
  const bare = parts.filter((w, i) => !(i === 0 && HONORIFIC.test(w)));
  const hon = parts.length > bare.length ? parts[0] : "";
  const forms = new Set<string>([name]);
  if (bare.length) forms.add(bare.join(" "));
  if (hon && bare.length) forms.add(`${hon} ${bare.at(-1)}`);
  for (const w of bare) if (w.replace(/[^\p{L}]/gu, "").length >= 3) forms.add(w);
  return [...forms].filter((f) => f.trim()).sort((a, b) => b.length - a.length);
}

// not inside a code or compound ("NINE-FOUR", "unit-NINE"): a hyphen joined to more letters/digits means it isn't the name
const namePattern = (forms: string[]) => new RegExp(`(?<![\\p{L}\\p{N}]|[\\p{L}\\p{N}]-)(${forms.map(esc).join("|")})(?![\\p{L}\\p{N}]|-[\\p{L}\\p{N}])`, "gu");

/** Has the player heard this name: in someone's quoted speech in narration, or in their own words? */
function heard(state: GameState, name: string): boolean {
  const re = namePattern(nameForms(name).filter((f) => f.split(/\s+/).length > 1 || !HONORIFIC.test(f)));
  // the player's own words, however old: creation, background, every line they typed (the chronicle keeps them)
  const own = [state.player.background, ...Object.values(state.player.flags ?? {}).filter((v): v is string => typeof v === "string"), ...(state.sim.chronicle ?? []).filter((c) => /(^|\] )player: "/.test(c.text)).map((c) => c.text)];
  for (const t of own) {
    re.lastIndex = 0;
    if (t && re.test(t)) return true;
  }
  re.lastIndex = 0;
  for (const r of state.recent) {
    if (re.test(r.player)) return true;
    re.lastIndex = 0;
    for (const q of quotes(r.dm)) {
      if (re.test(q)) return true;
      re.lastIndex = 0;
    }
  }
  return false;
}

/** The quoted spans of a text ("…" and “…”). */
export function quotes(text: string): string[] {
  return text.match(/"[^"]*"|“[^”]*”/g) ?? [];
}

/** Bring the registry in line with the NPC documents. Keeps what the player knows; picks up new and renamed people. */
export function syncPeople(state: GameState, world: World): Record<string, Person> {
  const reg = (state.sim.people ??= {});
  const seen = new Set<string>();
  let files: string[] = [];
  try {
    files = world.ls("npcs/");
  } catch {
    return reg;
  }
  for (const id of files) {
    let raw: string | null = null;
    try {
      raw = world.read(id);
    } catch {
      continue;
    }
    if (!raw) continue;
    seen.add(id);
    const name = fm(raw, "name") || /^#\s+(.+)$/m.exec(raw)?.[1]?.trim() || id.replace(/^npcs\/|\.md$/g, "");
    const knowsPlayer = fm(raw, "knows_player") || undefined;
    const prev = reg[id];
    const p: Person = prev ?? { id, name, descriptor: "", known: false, met: false };
    if (prev && prev.name !== name) p.known = false; // renamed (e.g. "the carer" got a real name): they must say it
    p.name = name;
    p.descriptor = descriptorOf(raw);
    p.knowsPlayer = knowsPlayer;
    p.location = world.canon(fm(raw, "location") || /^location:\s*([\w./-]+\.md)/im.exec(raw)?.[1] || "") || undefined; // bare "Location: x.md (lobby)" too
    p.dead = /^(dead|deceased|gone|destroyed)\b/i.test(fm(raw, "status"));
    if (knowsPlayer) {
      p.known = true; // they're in the player's own life: the player knows their name
      p.met = true;
    }
    if (!p.known && heard(state, name)) {
      p.known = true;
      p.knownTurn ??= state.turn;
    }
    reg[id] = p;
  }
  for (const id of Object.keys(reg)) if (!seen.has(id)) delete reg[id];
  return reg;
}

/** The people line for the WHERE block: who is here, and exactly what the player knows of each. */
export function peopleHere(state: GameState, location: string, max = 8): string[] {
  const out: string[] = [];
  for (const p of Object.values(state.sim.people ?? {})) {
    if (p.location !== location || p.dead) continue;
    const name = p.known ? `${p.name}` : `"${p.descriptor}" (real name ${p.name}, NOT KNOWN to the player: narrate them as "${p.descriptor}" until someone says the name aloud in dialogue)`;
    const rel = p.knowsPlayer ? `knows the player: ${p.knowsPlayer}` : p.met ? `met the player on-screen at turn ${p.metTurn ?? "?"} (no history before that)` : "has never met the player";
    out.push(`${name} [${p.id}; ${rel}]`);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Streams narration through, replacing names the player hasn't heard with the
 * person's descriptor, outside quoted speech. A name said aloud inside quotes
 * ("I'm Odette," she says) teaches it, and from then on it passes untouched.
 */
export class NameGate {
  private buf = "";
  private inQuote = false;
  private tail = ""; // last emitted characters, for sentence-start capitals
  private pend = ""; // output held back because it could still become "descriptor, descriptor"
  private hidden: Array<{ p: Person; re: RegExp; forms: string[] }>;
  learned = new Set<string>();
  private snap = new Set<string>();

  constructor(people: Person[], private emit: (s: string) => void) {
    this.hidden = people.filter((p) => !p.known && p.name.trim()).map((p) => {
      const forms = nameForms(p.name);
      return { p, re: namePattern(forms), forms };
    });
  }

  /** People documents changed mid-turn: gate the new set (what was learned stays learned). */
  setPeople(people: Person[]): void {
    this.hidden = people.filter((p) => !p.known && p.name.trim()).map((p) => {
      const forms = nameForms(p.name);
      return { p, re: namePattern(forms), forms };
    });
  }

  get active(): boolean {
    return this.hidden.some((h) => !this.learned.has(h.p.id));
  }

  /** A new model step starts: its text begins outside quotes; remember what was learned before it. */
  beginStep(): void {
    this.snap = new Set(this.learned);
    this.inQuote = false;
    this.buf = "";
  }

  /** The step's streamed text was discarded: forget what it taught. */
  reset(): void {
    this.learned = new Set(this.snap);
    this.inQuote = false;
    this.buf = "";
    this.tail = "";
    this.pend = "";
  }

  push(delta: string): void {
    if (!this.active && !this.buf) {
      this.out(delta);
      this.trackQuotes(delta);
      return;
    }
    this.buf += delta;
    let cut = Math.max(this.buf.lastIndexOf(" "), this.buf.lastIndexOf("\n")) + 1;
    if (cut <= 0) return;
    // don't split a multi-word name ("Dr. | Kray", "Odette | Pell") across the cut
    const head = this.buf.slice(0, cut);
    for (const h of this.hidden)
      for (const f of h.forms) {
        const words = f.split(/\s+/);
        for (let k = 1; k < words.length; k++) {
          const prefix = words.slice(0, k).join(" ") + " ";
          if (head.endsWith(prefix) && /(^|[^\p{L}\p{N}])$/u.test(head.slice(0, head.length - prefix.length))) cut = Math.min(cut, head.length - prefix.length);
        }
      }
    // hold back "the Wynn" at the end: whether it reads "the laundry owner" or "the laundry owner's laundry" depends on the next word
    for (const h of this.hidden)
      for (const f of h.forms) {
        const m = new RegExp(`(?<![\\p{L}])(the|a|an|this|that)\\s+${esc(f)}\\s*$`, "iu").exec(this.buf.slice(0, cut));
        if (m) cut = Math.min(cut, m.index);
      }
    // hold back a descriptor followed by a comma or bracket: an appositive name may come next
    // ("the night carer, Odette Pell, ...") and the echo can only be dropped while both are unsent
    {
      const h2 = this.buf.slice(0, cut).toLowerCase();
      for (const h of this.hidden) {
        const d = (h.p.descriptor || "").toLowerCase();
        if (!d) continue;
        const m = new RegExp(`${esc(d)}\\s*[,(—]?\\s*$`).exec(h2);
        if (m) cut = Math.min(cut, m.index);
        // ...or the start of one ("the night " before "carer, Odette")
        const words = d.split(/\s+/);
        for (let k = 1; k < words.length; k++) {
          const pre = words.slice(0, k).join(" ") + " ";
          if (h2.endsWith(pre) && /(^|[^\p{L}\p{N}])$/u.test(h2.slice(0, h2.length - pre.length))) cut = Math.min(cut, h2.length - pre.length);
        }
      }
    }
    if (cut <= 0) return;
    const safe = this.buf.slice(0, cut);
    this.buf = this.buf.slice(cut);
    this.out(this.process(safe));
  }

  flush(): void {
    const rest = this.buf;
    this.buf = "";
    if (rest) {
      this.out(this.active ? this.process(rest) : rest);
      if (!this.active) this.trackQuotes(rest);
    }
    const p = dedupeEcho(this.pend, this.descriptors());
    this.pend = "";
    if (p) this.emit(p);
  }

  private descriptors(): string[] {
    return [...new Set(this.hidden.map((h) => (h.p.descriptor || "the stranger").toLowerCase()))];
  }

  /**
   * Everything the reader sees passes through here. A replaced name can sit next
   * to the model's own descriptor in either order ("Odette, the night carer" /
   * "the night carer, Odette"), so the echo is collapsed on the output stream,
   * holding back only a tail that could still turn into one.
   */
  private out(s: string): void {
    if (!s) return;
    this.tail = (this.tail + s).slice(-8);
    const ds = this.descriptors();
    this.pend = dedupeEcho(this.pend + s, ds);
    const hold = echoHold(this.pend, ds);
    if (hold > 0) {
      this.emit(this.pend.slice(0, hold));
      this.pend = this.pend.slice(hold);
    } else if (hold < 0) {
      this.emit(this.pend);
      this.pend = "";
    }
  }

  private trackQuotes(s: string): void {
    for (const ch of s) {
      if (ch === "“") this.inQuote = true;
      else if (ch === "”") this.inQuote = false;
      else if (ch === '"') this.inQuote = !this.inQuote;
    }
  }

  private process(seg: string): string {
    let res = "";
    let run = "";
    const flushRun = () => {
      if (!run) return;
      if (this.inQuote) {
        for (const h of this.hidden) {
          h.re.lastIndex = 0;
          if (h.re.test(run)) this.learned.add(h.p.id);
        }
        res += run;
      } else res += this.replace(run, res);
      run = "";
    };
    for (const ch of seg) {
      const isQ = ch === '"' || ch === "“" || ch === "”";
      if (!isQ) {
        run += ch;
        continue;
      }
      flushRun();
      res += ch;
      if (ch === "“") this.inQuote = true;
      else if (ch === "”") this.inQuote = false;
      else this.inQuote = !this.inQuote;
    }
    flushRun();
    return res;
  }

  private replace(run: string, before: string): string {
    let text = run;
    for (const h of this.hidden) {
      if (this.learned.has(h.p.id)) continue;
      h.re.lastIndex = 0;
      text = text.replace(h.re, (m: string, _g, offset: number, whole: string) => {
        if (this.learned.has(h.p.id)) return m; // learned earlier in this same run
        // a name read off a lens tag, a badge or a sign is learned, not leaked
        const from = Math.max(whole.lastIndexOf(".", offset), whole.lastIndexOf("\n", offset)) + 1;
        const to = whole.slice(offset).search(/[.!?\n]/);
        const sentence = whole.slice(from, to < 0 ? undefined : offset + to);
        if (/\b(lens(es)?|badge|name ?tag|tags? (her|him|them)|tagged|label|nameplate|name plate|lanyard|overlay|reads|introduces|introduced)\b/i.test(sentence)) {
          this.learned.add(h.p.id);
          return m;
        }
        const rawPrior = this.tail + before + whole.slice(0, offset);
        const prior = rawPrior.replace(/\s+$/, "");
        // "someone named Odette", "a woman called Odette": the name is spoken in the scene, so it's heard
        if (/\b(named|called)$/i.test(prior)) {
          this.learned.add(h.p.id);
          return m;
        }
        // a lone first name or surname that is part of another proper noun ("Hollis Yard", "Kettle Hollis") isn't this person
        if (!/\s/.test(m) && (/^\s+\p{Lu}/u.test(whole.slice(offset + m.length)) || /\p{Lu}[\p{L}'-]*$/u.test(prior) && !/[.!?:\n—]$/.test(prior))) return m;
        // a sentence or paragraph start, including after closing speech: '..." \n\nOdette' -> 'The night carer'
        const start = !prior || /\n\s*$/.test(rawPrior) || /[.!?:\n—]["”’')\]]*$/.test(prior);
        let d = h.p.descriptor || "the stranger";
        // "the Marrow laundry": the name was used as a noun modifier after an article
        // -> "the laundry owner's laundry", never "the the laundry owner laundry"
        if (/\b(the|a|an|this|that)$/i.test(prior)) {
          d = d.replace(/^(the|a|an)\s+/i, "");
          if (/^\s+\p{Ll}/u.test(whole.slice(offset + m.length)) && !/^['’]s\b/.test(whole.slice(offset + m.length))) d += "'s";
        }
        return start ? d.charAt(0).toUpperCase() + d.slice(1) : d;
      });
    }
    return text;
  }
}

const SEP = String.raw`\s*[,(—–-]\s*|\s+`;
/** "the night carer, the night carer, in" -> "the night carer in"; "the night carer — the night carer — told" -> "the night carer told". */
export function dedupeEcho(text: string, descriptors: string[]): string {
  let t = text;
  for (const d0 of descriptors) {
    const d = esc(d0);
    t = t
      .replace(new RegExp(`(${d})\\s*([,(—–])\\s*${d}\\s*(?:\\2|\\))`, "gi"), "$1") // both separators: drop the whole echo
      .replace(new RegExp(`(${d})(?:${SEP})${d}(?![\\p{L}])`, "giu"), "$1");
  }
  return t;
}

/**
 * How much of `text` is safe to show now: -1 = all of it; otherwise the index
 * where a descriptor starts that might still be echoed ("the night carer, " with
 * "the night carer" or its separator possibly still to come).
 */
function echoHold(text: string, descriptors: string[]): number {
  const low = text.toLowerCase();
  let hold = -1;
  for (const d of descriptors) {
    const at = low.lastIndexOf(d);
    if (at < 0) continue;
    const after = low.slice(at + d.length);
    const m = /^(\s*[,(—–-]?\s*)/.exec(after)!;
    const restAfterSep = after.slice(m[0].length);
    const echoing = restAfterSep === "" || d.startsWith(restAfterSep) || new RegExp(`^${esc(d)}\\s*[,)—–]?\\s*$`).test(restAfterSep);
    if (echoing && (hold < 0 || at < hold)) hold = at;
  }
  return hold;
}

/** One-shot version of the gate (tests, and narration that never streamed). */
export function gateNames(text: string, people: Person[]): { text: string; learned: string[] } {
  let out = "";
  const g = new NameGate(people, (s) => (out += s));
  g.beginStep();
  g.push(text);
  g.flush();
  return { text: out, learned: [...g.learned] };
}

/** After a turn: names heard become known; documented people who appeared on the page have now met the player. */
export function afterNarration(state: GameState, narration: string, learned: Iterable<string>, playerInput: string): void {
  const reg = state.sim.people ?? {};
  for (const id of learned) if (reg[id] && !reg[id].known) Object.assign(reg[id], { known: true, knownTurn: state.turn });
  for (const p of Object.values(reg)) {
    const re = namePattern(nameForms(p.name));
    if (!p.known && re.test(playerInput)) Object.assign(p, { known: true, knownTurn: state.turn });
    re.lastIndex = 0;
    if (p.met || p.dead || p.location !== state.player.location) continue;
    const onPage = re.test(narration) || (p.descriptor.length > 6 && narration.toLowerCase().includes(p.descriptor.toLowerCase().replace(/^the /, "")));
    if (onPage) Object.assign(p, { met: true, metTurn: state.turn });
  }
}

/**
 * Two documents, one person? A new NPC document is the same person as an
 * existing one when it has no real name of its own ("the carer", "unnamed
 * woman") and its descriptor or role matches someone already documented at
 * the same place, or when it repeats an existing person's full name.
 */
export function sameAs(state: GameState, world: World, path: string, content: string): Person | null {
  const reg = syncPeople(state, world);
  if (reg[path]) return null; // rewriting an existing document is fine
  const name = fm(content, "name") || /^#\s+(.+)$/m.exec(content)?.[1]?.trim() || "";
  const loc = world.canon(fm(content, "location") || "") || "";
  const others = Object.values(reg).filter((p) => p.id !== path && !p.dead);
  const full = name.toLowerCase().replace(/\s+/g, " ").trim();
  const byName = others.find((p) => full && p.name.toLowerCase() === full);
  if (byName) return byName;
  const anonymous = !name || /^(the|a|an|unnamed|unknown|nameless)\b/i.test(name) || /\bunnamed\b/i.test(name) || name === name.toLowerCase();
  if (!anonymous) return null;
  const words = (t: string) => new Set((t.toLowerCase().match(/\p{L}{4,}/gu) ?? []).filter((w) => !["with", "unnamed", "woman", "person", "young", "older", "stranger"].includes(w)));
  const mine = words(`${name} ${descriptorOf(content)} ${fm(content, "role")} ${fm(content, "occupation")}`);
  return others.find((p) => (!loc || !p.location || p.location === loc) && [...words(p.descriptor)].some((w) => mine.has(w))) ?? null;
}

/** Canon lines about a documented person under a description ("an unnamed woman in grey") get tied to them. */
export function tagCanonPerson(state: GameState, fact: string): string {
  if (!/\b(unnamed|nameless|unknown|a (woman|man|person|stranger)|an? \w+ (woman|man|person))\b/i.test(fact)) return fact;
  if (/^\[= /.test(fact)) return fact;
  const here = state.player.location;
  const words = (t: string) => (t.toLowerCase().match(/\p{L}{4,}/gu) ?? []).filter((w) => !["with", "unnamed", "woman", "person", "stranger", "night"].includes(w));
  const lower = fact.toLowerCase();
  const hit = Object.values(state.sim.people ?? {}).find((p) => !p.dead && (p.location === here || !here) && words(p.descriptor).some((w) => lower.includes(w)));
  return hit ? `[= ${hit.name}] ${fact}` : fact;
}

const STARTERS = new Set("the then when while your you she he they her his their its our behind outside inside above below across after before somewhere someone something nobody everyone outside over under near past through there here this that these those what who where why how one two three four five six seven eight nine ten every each some most many few all both neither either nothing no not yes and but for with without from into onto upon at by in on of to as if so yet still even just only maybe perhaps later now today tonight tomorrow yesterday morning evening night day week down up out off back again around beyond against along among between beside besides toward towards within until".split(" "));

/**
 * Capitalised two-word names the narration introduced outside dialogue that no
 * document, lore file or earlier dialogue knows: a stranger named by the
 * narrator ("Your fist catches Teodor Lusk").
 */
export function inventedNames(narration: string, state: GameState, world: World): string[] {
  const outside = narration.replace(/"[^"]*"|“[^”]*”/g, " ");
  const said = [...state.recent.map((r) => r.player), ...state.recent.flatMap((r) => quotes(r.dm)), state.player.name].join(" ");
  const out = new Set<string>();
  for (const m of outside.matchAll(/(?<![\p{L}])([A-Z][a-z]{2,})\s+([A-Z][a-z]{2,}(?:-[A-Z][a-z]+)?)(?![\p{L}])/gmu)) {
    if (STARTERS.has(m[1].toLowerCase())) continue;
    const full = `${m[1]} ${m[2]}`;
    if (said.includes(full) || said.includes(m[2])) continue;
    let known = false;
    try {
      known = world.grep(esc(full), { max: 1 }).length > 0;
    } catch {
      known = true; // can't check: don't accuse
    }
    if (!known) out.add(full);
    if (out.size >= 3) break;
  }
  return [...out];
}

/** An NPC document as its parts: the intro and each "## Heading" (or bare "Key: value" line), lower-cased keys. */
export function docParts(raw: string): { intro: string; parts: Record<string, string> } {
  const body = raw.replace(/^---\n[\s\S]*?\n---\s*/, "");
  const parts: Record<string, string> = {};
  const chunks = body.split(/^##\s+/m);
  const intro = (chunks.shift() ?? "")
    .split("\n")
    .filter((l) => {
      const kv = /^(wants|fears|secrets?|knows|memory|voice|state|descriptor|location|disposition)\s*:\s*(.+)$/i.exec(l.trim());
      if (kv) {
        const k = kv[1].toLowerCase().replace(/s$/, "") === "secret" ? "secrets" : kv[1].toLowerCase();
        if (!["descriptor", "location"].includes(k)) parts[k] = [parts[k], kv[2].trim()].filter(Boolean).join("\n");
        return false;
      }
      return !/^#\s/.test(l);
    })
    .join("\n")
    .trim();
  for (const c of chunks) {
    const nl = c.indexOf("\n");
    const head = (nl < 0 ? c : c.slice(0, nl)).trim().toLowerCase();
    const text = (nl < 0 ? "" : c.slice(nl + 1)).trim();
    const key = /^wants/.test(head) ? "wants" : /^fears?/.test(head) ? "fears" : /^secrets?/.test(head) ? "secrets" : /^knows/.test(head) ? "knows" : /^memor/.test(head) ? "memory" : /^(voice|how they talk|speech)/.test(head) ? "voice" : head;
    if (text) parts[key] = [parts[key], text].filter(Boolean).join("\n");
  }
  return { intro, parts };
}

const DESC_STOP = new Set(["with", "from", "that", "this", "their", "faded", "young", "older", "small", "tall", "short", "worn", "grey", "gray", "dark", "pale", "long", "heavy", "thin", "broad", "quiet", "loud", "woman", "man's", "person", "someone"]);
const oneLine = (t: string, n: number) => {
  const s = t.replace(/^\s*[-*]\s*/gm, "").replace(/\s*\n\s*/g, "; ").replace(/\s+/g, " ").trim();
  return s.length > n ? s.slice(0, n).replace(/\s+\S*$/, "") + "…" : s;
};

/**
 * The CAST block: the inner life of the people in this scene (and anyone the
 * player names), straight from their documents, so the narrator plays each one
 * from what they want, fear, hide, know and remember, not from a descriptor.
 */
export function castBlock(state: GameState, world: World, location: string, input: string, lastNarration = "", maxChars = 2600): string {
  const reg = Object.values(state.sim.people ?? {}).filter((p) => !p.dead);
  const said = onPage;
  const here = reg.filter((p) => p.location === location);
  const named = reg.filter((p) => p.location !== location && p.known && said(p, input));
  const score = (p: Person) => (said(p, input) ? 2 : 0) + (said(p, lastNarration) ? 1 : 0);
  const cast = [...here.sort((a, b) => score(b) - score(a)), ...named].slice(0, 6);
  const out: string[] = [];
  let budget = maxChars;
  // the familiar is always with the player: a companion with a voice and a memory, not a search engine
  const fam = world.read("familiar.md");
  if (fam) {
    const { parts } = docParts(fam);
    const name = fm(fam, "name");
    const mem = (parts.memory ?? "").split("\n").map((l) => l.trim().replace(/^[-*]\s*/, "")).filter(Boolean);
    const text = [
      `- YOUR FAMILIAR${name && !/^the player's familiar$/i.test(name) ? ` "${name}"` : ""} [familiar.md; always with the player, speaks privately in their ear: nobody else hears it or what it shows the player, only what the player says aloud]`,
      parts.voice ? `  voice: ${oneLine(parts.voice, 260)}` : "",
      parts.wants ? `  wants: ${oneLine(parts.wants, 200)}` : "",
      parts.knows ? `  knows: ${oneLine(parts.knows, 160)}` : "",
      parts.secrets ? `  hides (even from itself): ${oneLine(parts.secrets, 200)}` : "",
      mem.length ? `  remembers: ${mem.slice(-3).join(" | ").slice(0, 360)}` : "",
    ].filter(Boolean).join("\n");
    budget -= text.length;
    out.push(text);
  }
  if (!cast.length && !out.length) return "";
  for (const p of cast) {
    const raw = world.read(p.id) ?? "";
    const { intro, parts } = docParts(raw);
    const disp = fm(raw, "disposition");
    const who = p.known ? p.name : `${p.descriptor} (real name ${p.name}; the player hasn't heard it)`;
    const rel = p.knowsPlayer ? `knows the player: ${p.knowsPlayer}` : p.met ? `met the player on turn ${p.metTurn ?? "?"}` : "a stranger to the player";
    const where = p.location === location ? "" : ` NOT HERE (at ${p.location ?? "unknown"}): only what the player says about them`;
    const big = score(p) > 0 || cast.indexOf(p) < 2; // the people in the exchange (or the first two) get the full page
    const mem = (parts.memory ?? "").split("\n").map((l) => l.trim()).filter((l) => /\S/.test(l));
    const lines = [
      `- ${who} [${p.id}; ${rel}${disp ? `; mood toward the world: ${disp}` : ""}]${where}`,
      intro ? `  who: ${oneLine(intro, big ? 220 : 110)}` : "",
      parts.voice ? `  voice: ${oneLine(parts.voice, 120)}` : "",
      parts.wants ? `  wants: ${oneLine(parts.wants, big ? 200 : 100)}` : "",
      big && parts.fears ? `  fears: ${oneLine(parts.fears, 140)}` : "",
      big && parts.secrets ? `  hides: ${oneLine(parts.secrets, 220)}` : "",
      big && parts.knows ? `  knows: ${oneLine(parts.knows, 220)}` : "",
      planLine(state, p.id),
      mem.length ? `  remembers: ${mem.slice(big ? -5 : -2).map((l) => l.replace(/^[-*]\s*/, "")).join(" | ").slice(0, big ? 600 : 220)}` : "",
    ].filter(Boolean);
    const text = lines.join("\n");
    if (budget - text.length < 0 && out.length) break;
    budget -= text.length;
    out.push(text);
  }
  return `CAST (play each person from this, not from a stock type: they act on what they want and fear, in their own voice; what they hide shows only in behaviour, slips or when earned; they share what they know when it suits them or the price is right; they remember exactly what is listed and nothing more; they know only what they saw, heard aloud or were told. A habit or prop (a rosary, a tic, a catchphrase) shows at most once every few turns: vary how they show themselves):\n${out.join("\n")}`;
}

/** Append a line to an NPC's ## Memory (created if missing). Keeps the newest 30. */
export function addMemory(world: World, id: string, line: string, state?: GameState): void {
  // who learned what, when, is part of the story: logged (src/story.ts); the person's document is where it lives
  if (state) record(state, "memory", [id, line]);
  const raw = world.read(id);
  if (raw === null) return;
  const entry = `- ${line.replace(/\s+/g, " ").trim()}`;
  const m = /^##\s+Memory[^\n]*\n/im.exec(raw);
  if (!m) return void world.write(id, `${raw.trimEnd()}\n\n## Memory\n${entry}\n`);
  const start = m.index + m[0].length;
  const rest = raw.slice(start);
  const next = /^##?\s/m.exec(rest);
  const sec = (next ? rest.slice(0, next.index) : rest).split("\n").filter((l) => l.trim());
  const lines = [...sec, entry].slice(-30);
  world.write(id, `${raw.slice(0, start)}${lines.join("\n")}\n${next ? `\n${rest.slice(next.index)}` : ""}`);
}

const RUMOR_DELAY = 6 * 60; // game minutes before word gets around
const RUMOR_REACH = 3; // people per rumour

/**
 * Word gets around, with provenance: a notable thing someone saw reaches the
 * people tied to them (same faction or same place) a few hours later, as a
 * "heard from" memory. Knowledge travels only along these lines, never by magic.
 */
export function spreadRumors(state: GameState, world: World): string[] {
  const now = state.clock.day * 1440 + state.clock.minute;
  const reg = state.sim.people ?? {};
  const out: string[] = [];
  const factionOf = (id: string) => fm(world.read(id) ?? "", "faction");
  for (const r of state.sim.rumors ?? []) {
    if (now - r.at < RUMOR_DELAY || r.reached.length >= RUMOR_REACH) continue;
    const src = reg[r.from];
    if (!src) continue;
    const fac = factionOf(r.from);
    const ties = Object.values(reg).filter((p) => p.id !== r.from && !p.dead && !r.reached.includes(p.id) && ((fac && factionOf(p.id) === fac) || (src.location && p.location === src.location)));
    for (const p of ties.slice(0, RUMOR_REACH - r.reached.length)) {
      addMemory(world, p.id, `[${clockOf(now)}] (heard from ${src.name}) ${r.text}`, state);
      r.reached.push(p.id);
      out.push(`${p.name} heard from ${src.name}`);
    }
    if (!ties.length) r.reached.push("(nobody)"); // no one to tell: let it go after this
  }
  if (state.sim.rumors) state.sim.rumors = state.sim.rumors.filter((r) => r.reached.length < RUMOR_REACH && now - r.at < 7 * 1440);
  return out;
}
const clockOf = (m: number) => `Day ${Math.floor(m / 1440)}, ${String(Math.floor((m % 1440) / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Is this person in the text, by name or by a telling word of their descriptor ("the carer" for "the night carer")? */
export function onPage(p: Person, t: string): boolean {
  if (!t) return false;
  const re = namePattern(nameForms(p.name));
  const low = t.toLowerCase();
  const words = (p.descriptor.toLowerCase().match(/\p{L}{4,}/gu) ?? []).filter((w) => !DESC_STOP.has(w));
  return re.test(t) || words.some((w) => new RegExp(`\\b${w}`, "u").test(low));
}

/** For CAST: what this person means to do next, from their own plan (src/schedule.ts). */
function planLine(state: GameState, id: string): string {
  const s = state.sim.schedules?.[id];
  const step = s?.steps.find((x) => !x.done);
  if (!s || !step) return "";
  return `  own plans: ${s.goal ? `${s.goal}; ` : ""}next, ${step.what} (${whenLong(step.at)})`;
}
