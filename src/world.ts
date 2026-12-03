/**
 * World store: SQLite (node:sqlite) + FTS5.
 *
 * Every entity (place, person, org, item, event, thread...) is a markdown
 * document with YAML-ish frontmatter: the format the model reads and writes
 * most naturally. Under the hood each save is ONE sqlite file:
 *   entities  path -> markdown body + extracted metadata (type, name, realm, depth, faction, tags)
 *   fts       BM25-ranked full-text index (porter stemming) over entities + lore sections
 *   links     graph edges: any `npcs/x.md`-style path mentioned in a body
 *   kv        game state JSON
 *
 * Why: in a 10k-document retrieval experiment (scripts/, see README),
 * a single DM-written grep regex found the right document first only 64% of
 * the time; FTS5 BM25 got 97% at ~1ms/query. Embeddings tied FTS5 at 25x the
 * latency plus an external API, so they're not used (yet).
 *
 * Lore (the design bible) stays as markdown files on disk, read-only, and is
 * indexed per `## section` on open so search() can land on the right section.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

// node:sqlite prints an ExperimentalWarning on load; keep the game screen clean.
const origEmit = process.emitWarning;
process.emitWarning = ((w: string | Error, ...rest: unknown[]) => {
  if (String(typeof w === "string" ? w : w.message).includes("SQLite")) return;
  return (origEmit as (...a: unknown[]) => void).call(process, w, ...rest);
}) as typeof process.emitWarning;
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");
type DB = InstanceType<typeof DatabaseSync>;

export interface GrepHit {
  file: string;
  line: number;
  text: string;
}
export interface GrepOptions {
  dir?: string;
  ignoreCase?: boolean;
  max?: number;
}
export interface SearchHit {
  path: string;
  section?: string;
  name?: string;
  type?: string;
  snippet: string;
}
export interface SearchOptions {
  type?: string; // npc, location, faction, ...
  dir?: string; // path prefix, e.g. "npcs/" or "lore/"
  limit?: number;
}

const LORE = "lore/";
// Any relative path to a markdown document links (minds/, species/, crews/ ... as the world invents them).
const PATH_RE = /\b[a-z0-9][\w-]*(?:\/[\w.-]+)+?\.md\b/gi;

export interface Meta {
  type?: string;
  name?: string;
  realm?: string;
  depth?: string;
  faction?: string;
  tags?: string;
}

/** Parse a `---` frontmatter block (flat key: value lines). */
export function frontmatter(body: string): Meta {
  // tolerate Windows line endings, a byte-order mark and leading blank lines
  body = String(body ?? "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").replace(/^\s*\n/, "");
  const m = /^---\n([\s\S]*?)\n---/.exec(body);
  const out: Record<string, string> = {};
  if (m) {
    for (const line of m[1].split("\n")) {
      const kv = /^([A-Za-z_]+):\s*(.*)$/.exec(line);
      // values may carry inline "# comments" (as in the prompt's template) or quotes
      if (kv) out[kv[1].toLowerCase()] = kv[2].replace(/\s+#.*$/, "").trim().replace(/^(["'])(.*)\1$/, "$2").trim();
    }
  }
  if (!out.name) out.name = /^#\s+(.+)$/m.exec(body)?.[1]?.trim() ?? "";
  return {
    type: out.type,
    name: out.name,
    realm: out.realm,
    depth: out.depth ?? out.layer,
    faction: out.faction,
    tags: (out.tags ?? "").replace(/[[\]]/g, ""),
  };
}

export class World {
  readonly db: DB;

  constructor(
    dbPath: string,
    readonly loreDir: string,
  ) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec(`
      pragma journal_mode = wal;
      pragma busy_timeout = 5000;
      create table if not exists entities(
        path text primary key, type text, name text, realm text, depth text, faction text, tags text,
        body text not null, updated integer not null default 0);
      create virtual table if not exists fts using fts5(
        path unindexed, section unindexed, name, tags, body, tokenize = 'porter unicode61');
      create table if not exists links(src text not null, dst text not null, primary key (src, dst));
      create index if not exists links_dst on links(dst);
      create table if not exists kv(k text primary key, v text not null);
      create table if not exists attrs(
        entity text not null, key text not null, value text not null,
        turn integer not null default 0, source text not null default '',
        primary key (entity, key));
      create table if not exists attr_log(
        id integer primary key autoincrement, entity text not null, key text not null,
        old text, new text, turn integer not null default 0, source text not null default '');
      create index if not exists attr_log_entity on attr_log(entity, id);
    `);
    this.indexLore();
  }

  // ---- lore (read-only files, indexed per section) ----------------------
  private indexLore() {
    // Skip the re-index when the lore files haven't changed since the last open.
    const files = walk(this.loreDir);
    const stamp = files.map((f) => `${f}:${fs.statSync(f).size}:${fs.statSync(f).mtimeMs}`).join("|");
    const prev = this.db.prepare("select v from kv where k = 'lore.stamp'").get() as { v: string } | undefined;
    if (prev?.v === JSON.stringify(stamp)) return;
    this.db.exec("savepoint lore");
    try {
      this.db.exec(`delete from fts where substr(path, 1, 5) = 'lore/'`);
      const ins = this.db.prepare("insert into fts(path, section, name, tags, body) values (?, ?, ?, '', ?)");
      for (const file of files) {
        const rel = LORE + path.relative(this.loreDir, file).split(path.sep).join("/");
        const text = fs.readFileSync(file, "utf8");
        // chunk at ## and ### headings so hits point to a useful section
        for (const part of text.split(/\n(?=#{2,3} )/)) {
          const heading = /^#{1,3}\s+(.+)$/m.exec(part)?.[1]?.trim() ?? "";
          ins.run(rel, heading, heading, part);
        }
      }
      this.db.prepare("insert into kv(k, v) values ('lore.stamp', ?) on conflict(k) do update set v = excluded.v").run(JSON.stringify(stamp));
      this.db.exec("release lore");
    } catch (e) {
      this.db.exec("rollback to lore");
      this.db.exec("release lore");
      throw e;
    }
  }

  /** Canonical key for a document path (what write() stores it under). */
  canon(p: string): string {
    return canon(p);
  }

  private lorePath(p: string): string | null {
    const clean = canon(p);
    if (!clean.startsWith(LORE)) return null;
    const full = path.resolve(this.loreDir, clean.slice(LORE.length));
    const back = path.relative(this.loreDir, full);
    if (back.startsWith("..") || path.isAbsolute(back)) throw new Error(`path escapes lore: ${p}`);
    return full;
  }

  // ---- entities ---------------------------------------------------------
  exists(p: string): boolean {
    const lp = this.lorePath(p);
    if (lp) return fs.existsSync(lp);
    return Boolean(this.db.prepare("select 1 from entities where path = ?").get(canon(p)));
  }

  read(p: string): string | null {
    const lp = this.lorePath(p);
    if (lp) return fs.existsSync(lp) && fs.statSync(lp).isFile() ? fs.readFileSync(lp, "utf8") : null;
    const row = this.db.prepare("select body from entities where path = ?").get(canon(p)) as { body: string } | undefined;
    return row?.body ?? null;
  }

  write(p: string, content: string): string {
    const key = this.writable(p);
    if (typeof content !== "string") throw new Error(`write(${key}): content must be a string (got ${content === null ? "null" : typeof content})`);
    const body = content.replace(/\0/g, "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trimEnd() + "\n";
    const meta = frontmatter(body);
    this.db.exec("savepoint w");
    try {
      this.db
        .prepare(
          `insert into entities(path, type, name, realm, depth, faction, tags, body, updated)
           values (?, ?, ?, ?, ?, ?, ?, ?, unixepoch())
           on conflict(path) do update set type=excluded.type, name=excluded.name, realm=excluded.realm,
             depth=excluded.depth, faction=excluded.faction, tags=excluded.tags, body=excluded.body, updated=excluded.updated`,
        )
        .run(key, meta.type ?? null, meta.name ?? null, meta.realm ?? null, meta.depth ?? null, meta.faction ?? null, meta.tags ?? null, body);
      this.db.prepare("delete from fts where path = ?").run(key);
      // Big append-only documents (codex, history, a long ## Log) are indexed in chunks:
      // snippet() over one huge row is quadratic and froze searches at a few MB.
      const insFts = this.db.prepare("insert into fts(path, section, name, tags, body) values (?, ?, ?, ?, ?)");
      for (const chunk of chunks(body)) insFts.run(key, chunk.section, meta.name ?? "", meta.tags ?? "", chunk.text);
      this.db.prepare("delete from links where src = ?").run(key);
      const ins = this.db.prepare("insert or ignore into links(src, dst) values (?, ?)");
      for (const dst of new Set(body.match(PATH_RE) ?? [])) if (dst !== key) ins.run(key, dst);
      this.db.exec("release w");
    } catch (e) {
      this.db.exec("rollback to w");
      this.db.exec("release w");
      throw e;
    }
    return key;
  }

  append(p: string, text: string): string {
    const key = this.writable(p);
    if (typeof text !== "string") throw new Error(`append(${key}): text must be a string`);
    const cur = this.read(key) ?? "";
    return this.write(key, (cur ? cur.trimEnd() + "\n" : "") + String(text).trimEnd());
  }

  /** Replace exactly one occurrence of `find`. */
  patch(p: string, find: string, replace: string): void {
    const key = this.writable(p);
    const src = this.read(key);
    if (src === null) throw new Error(`no such file: ${p}`);
    const count = src.split(find).length - 1;
    if (count !== 1) throw new Error(`patch: expected exactly 1 match in ${p}, found ${count}`);
    if (typeof find !== "string" || !find || typeof replace !== "string") throw new Error("patch: find and replace must be strings (find non-empty)");
    this.write(key, src.replace(find, () => replace));
  }

  remove(p: string): void {
    const key = this.writable(p);
    this.db.prepare("delete from entities where path = ?").run(key);
    this.db.prepare("delete from fts where path = ?").run(key);
    this.db.prepare("delete from links where src = ?").run(key);
  }

  /** List entity paths under a prefix (lore files included for "lore/"). */
  ls(dir = ""): string[] {
    const d = dirKey(dir);
    if (isLoreDir(d)) {
      return walk(this.loreDir)
        .map((f) => LORE + path.relative(this.loreDir, f).split(path.sep).join("/"))
        .filter((f) => d === "lore" || f === d || f.startsWith(d + "/"));
    }
    // exact, case-sensitive, folder-boundary prefix ("npcs/" never matches "npcs-archive/")
    const pre = d ? d + "/" : "";
    const rows = this.db.prepare("select path from entities where path = ? or substr(path, 1, ?) = ? order by path").all(d, pre.length, pre) as { path: string }[];
    return rows.map((r) => r.path);
  }

  /** Regex over lines (exact matching). World + lore by default. */
  grep(pattern: string, opts: GrepOptions = {}): GrepHit[] {
    const src = String(pattern);
    // Catastrophic-backtracking shapes like (a+)+ or (x*)* can freeze the game: refuse them.
    if (/\((?:[^()\\]|\\.)*[+*](?:[^()\\]|\\.)*\)\s*[+*{]/.test(src)) throw new Error("grep: nested quantifiers like (a+)+ are not allowed; simplify the pattern or use search()");
    const re = new RegExp(src, opts.ignoreCase === false ? "" : "i");
    const max = Math.max(1, Math.min(200, Math.floor(Number(opts.max) || 40)));
    const hits: GrepHit[] = [];
    const t0 = Date.now();
    const scan = (file: string, text: string) => {
      const lines = text.split("\n");
      for (let i = 0; i < lines.length && hits.length < max; i++) {
        if (re.test(lines[i].slice(0, 2000))) hits.push({ file, line: i + 1, text: lines[i].slice(0, 240) });
        if ((i & 255) === 0 && Date.now() - t0 > 1500) throw new Error("grep: took too long; narrow it with {dir} or use search()");
      }
    };
    const d = opts.dir !== undefined ? dirKey(opts.dir) : "";
    if (!isLoreDir(d)) {
      const pre = d ? d + "/" : "";
      const rows = this.db.prepare("select path, body from entities where path = ? or substr(path, 1, ?) = ? order by updated desc").all(d, pre.length, pre) as { path: string; body: string }[];
      for (const r of rows) {
        scan(r.path, r.body);
        if (hits.length >= max) return hits;
      }
    }
    if (opts.dir === undefined || d === "" || isLoreDir(d)) {
      for (const f of this.ls(isLoreDir(d) ? d : "lore")) {
        scan(f, this.read(f) ?? "");
        if (hits.length >= max) return hits;
      }
    }
    return hits;
  }

  /**
   * Ranked full-text search (BM25 + stemming). Pass natural words; they are
   * OR-ed, so more matching words rank higher. Best for fuzzy recall:
   * search("tall man night market stall").
   */
  search(query: string, opts: SearchOptions = {}): SearchHit[] {
    // Unicode-aware terms (Zoë, Ångström, 東京); each quoted, so FTS operators can't be injected.
    const terms = [...new Set(String(query).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])]
      .filter((t) => (t.length >= 2 || /[^\x00-\x7f]/.test(t)) && !STOP.has(t))
      .slice(0, 40);
    if (!terms.length) return [];
    const match = terms.map((t) => `"${t.replace(/"/g, '""')}"`).join(" OR ");
    const limit = Math.max(1, Math.min(50, Math.floor(Number(opts.limit) || 8)));
    let sql = `select f.path, f.section, f.name, e.type, snippet(fts, 4, '[', ']', ' … ', 16) as snippet
               from fts f left join entities e on e.path = f.path where fts match ?`;
    const args: (string | number)[] = [match];
    if (opts.dir) {
      const d = dirKey(opts.dir);
      sql += " and (f.path = ? or substr(f.path, 1, ?) = ?)";
      args.push(d, d.length + 1, d + "/");
    }
    if (opts.type) {
      sql += " and e.type = ?";
      args.push(opts.type);
    }
    sql += " order by bm25(fts, 0, 0, 4.0, 2.0, 1.0) limit ?";
    args.push(limit * 3);
    // chunked documents can match several times: keep each document's best chunk
    const seen = new Set<string>();
    const rows = (this.db.prepare(sql).all(...args) as unknown as SearchHit[]).filter((h) => {
      const k = `${h.path}#${h.path.startsWith(LORE) ? h.section : ""}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    return rows.slice(0, limit).map((h) => ({
      path: h.path,
      ...(h.section && h.path.startsWith(LORE) ? { section: h.section } : {}),
      ...(h.name ? { name: h.name } : {}),
      ...(h.type ? { type: h.type } : {}),
      snippet: h.snippet.replace(/\s+/g, " "),
    }));
  }

  /** Graph neighbours: what this entity mentions, and what mentions it. */
  links(p: string): { out: string[]; in: string[] } {
    const key = canon(p);
    const out = (this.db.prepare("select dst from links where src = ?").all(key) as { dst: string }[]).map((r) => r.dst);
    const inn = (this.db.prepare("select src from links where dst = ?").all(key) as { src: string }[]).map((r) => r.src);
    return { out, in: inn };
  }

  /** Read one `## Heading` section of a document. */
  section(p: string, heading: string): string | null {
    const src = this.read(p);
    if (src === null) return null;
    const lines = src.split("\n");
    const want = heading.toLowerCase().replace(/^#+\s*/, "");
    const start = lines.findIndex((l) => /^#{2,3}\s/.test(l) && l.replace(/^#+\s+/, "").trim().toLowerCase().startsWith(want));
    if (start < 0) return null;
    const level = /^(#+)/.exec(lines[start])![1].length;
    let end = lines.length;
    for (let i = start + 1; i < lines.length; i++) {
      const m = /^(#+)\s/.exec(lines[i]);
      if (m && m[1].length <= level) {
        end = i;
        break;
      }
    }
    return lines.slice(start + 1, end).join("\n").trim();
  }

  count(): number {
    return (this.db.prepare("select count(*) as n from entities").get() as { n: number }).n;
  }

  // ---- attributes (tracked state of people, places, objects) -------------
  /**
   * Set one attribute (null/"" clears it). Every change is logged with the turn
   * and who made it, so "what was she holding at turn 3" has an answer.
   * Returns false when nothing changed.
   */
  setAttr(entity: string, key: string, value: string | null, turn: number, source: string): boolean {
    const old = (this.db.prepare("select value from attrs where entity = ? and key = ?").get(entity, key) as { value: string } | undefined)?.value ?? null;
    const v = value === null || value === "" ? null : value;
    if (old === v) return false;
    if (v === null) this.db.prepare("delete from attrs where entity = ? and key = ?").run(entity, key);
    else this.db.prepare("insert into attrs(entity, key, value, turn, source) values (?, ?, ?, ?, ?) on conflict(entity, key) do update set value = excluded.value, turn = excluded.turn, source = excluded.source").run(entity, key, v, turn, source);
    this.db.prepare("insert into attr_log(entity, key, old, new, turn, source) values (?, ?, ?, ?, ?, ?)").run(entity, key, old, v, turn, source);
    return true;
  }
  /** Current attributes of one entity. */
  getAttrs(entity: string): Array<{ key: string; value: string; turn: number; source: string }> {
    return (this.db.prepare("select key, value, turn, source from attrs where entity = ? order by key").all(entity) as Array<{ key: string; value: string; turn: number; source: string }>).map((r) => ({ ...r }));
  }
  /** Entities whose attribute `key` has exactly this value (e.g. objects whose location is here). */
  entitiesWhere(key: string, value: string): string[] {
    return (this.db.prepare("select entity from attrs where key = ? and value = ? order by entity").all(key, value) as { entity: string }[]).map((r) => r.entity);
  }
  /** Change history, newest first. */
  attrHistory(entity: string, limit = 20): Array<{ key: string; old: string | null; new: string | null; turn: number; source: string }> {
    return (this.db.prepare("select key, old, new, turn, source from attr_log where entity = ? order by id desc limit ?").all(entity, Math.max(1, Math.min(200, limit))) as Array<{ key: string; old: string | null; new: string | null; turn: number; source: string }>).map((r) => ({ ...r }));
  }

  // ---- key/value (game state) -------------------------------------------
  /** Parsed value, or null if missing. Throws CorruptValueError (never silently null) if it can't be parsed. */
  getKV<T>(k: string): T | null {
    const row = this.db.prepare("select v from kv where k = ?").get(k) as { v: string } | undefined;
    if (!row) return null;
    try {
      return JSON.parse(row.v) as T;
    } catch {
      throw new CorruptValueError(k);
    }
  }
  setKV(k: string, v: unknown): void {
    this.db.prepare("insert into kv(k, v) values (?, ?) on conflict(k) do update set v = excluded.v").run(k, JSON.stringify(v));
  }

  /** Import a directory of markdown files as entities (used for the seed world). */
  importDir(dir: string): number {
    let n = 0;
    for (const f of walk(dir)) {
      this.write(path.relative(dir, f).split(path.sep).join("/"), fs.readFileSync(f, "utf8"));
      n++;
    }
    return n;
  }

  /** Dump every entity to a folder of .md files (for reading/debugging a save). */
  exportDir(dir: string): number {
    const rows = this.db.prepare("select path, body from entities").all() as { path: string; body: string }[];
    for (const r of rows) {
      const f = path.join(dir, r.path);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, r.body);
    }
    return rows.length;
  }

  /** Named savepoints for longer transactions (a whole DM turn spans several awaits). */
  savepoint(name: string) {
    this.db.exec(`savepoint ${name.replace(/\W/g, "")}`);
  }
  release(name: string) {
    this.db.exec(`release ${name.replace(/\W/g, "")}`);
  }
  rollbackTo(name: string) {
    const n = name.replace(/\W/g, "");
    this.db.exec(`rollback to ${n}`);
    this.db.exec(`release ${n}`);
  }

  /**
   * Run fn atomically: if it throws, every document write inside it is undone.
   * (Savepoints nest, so write() inside still works.)
   */
  atomic<T>(fn: () => T): T {
    this.db.exec("savepoint atom");
    try {
      const r = fn();
      this.db.exec("release atom");
      return r;
    } catch (e) {
      this.db.exec("rollback to atom");
      this.db.exec("release atom");
      throw e;
    }
  }

  close() {
    this.db.close();
  }

  private writable(p: string): string {
    const key = canon(p);
    if (isLoreDir(key.toLowerCase())) throw new Error("lore/ is read-only; write world files elsewhere");
    if (!key || key.split("/").includes("..")) throw new Error(`bad path: ${p}`);
    return key;
  }
}

const STOP = new Set(
  "the and who that with was has for from this they their about guy woman man person one some someone thing near into onto what where when which there here she her his him its are were been have had not but".split(" "),
);

/** Canonical document key: forward slashes, no ./ or //, no leading slash, .md added if no extension. */
export function canon(p: string): string {
  let k = String(p ?? "").split("\0")[0].trim().replace(/\\/g, "/"); // a NUL ends the path, as in C
  k = k.split("/").filter((seg) => seg !== "" && seg !== ".").join("/");
  if (!k) return "";
  // only real document extensions count ("npcs/dr.smith" is a name, not an extension)
  if (/\.(md|txt)$/i.test(k)) k = k.replace(/\.(md|txt)$/i, (m) => m.toLowerCase());
  else k += ".md";
  return k;
}

export class CorruptValueError extends Error {
  constructor(readonly key: string) {
    super(`stored value "${key}" is corrupt (not valid JSON)`);
  }
}

/** Split a document into ~12KB chunks at section or line boundaries for indexing. */
function chunks(body: string): Array<{ section: string; text: string }> {
  const MAX = 12_000;
  if (body.length <= MAX) return [{ section: "", text: body }];
  const out: Array<{ section: string; text: string }> = [];
  let cur = "";
  let n = 0;
  for (const line of body.split("\n")) {
    if (cur.length + line.length > MAX && cur) {
      out.push({ section: `part ${++n}`, text: cur });
      cur = "";
    }
    cur += line.slice(0, MAX) + "\n";
  }
  if (cur) out.push({ section: `part ${++n}`, text: cur });
  return out;
}

/** Directory prefix: forward slashes, no leading slash, no extension added. */
function dirKey(p: string): string {
  return String(p ?? "").trim().replace(/\\/g, "/").split("/").filter((seg) => seg !== "" && seg !== ".").join("/");
}

const isLoreDir = (d: string) => d === "lore" || d.startsWith("lore/");

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(full));
    else if (/\.(md|txt)$/.test(e.name)) out.push(full);
  }
  return out;
}
