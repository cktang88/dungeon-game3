/**
 * The world is a directory of markdown files — one file per place, person,
 * item, faction or secret. Nothing is loaded into the model's context unless
 * the DM greps or reads for it, so the world can grow without bound while each
 * turn's prompt stays small ("infinite state").
 *
 * Two roots are visible to the DM through one virtual namespace:
 *   lore/...   read-only design bible (setting, bestiary, the hidden mystery)
 *   anything else -> this save's mutable world directory
 */
import fs from "node:fs";
import path from "node:path";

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

const LORE_PREFIX = "lore/";

export class World {
  constructor(
    readonly worldDir: string,
    readonly loreDir: string,
  ) {
    fs.mkdirSync(worldDir, { recursive: true });
  }

  /** Map a virtual path to a real one, refusing anything that escapes its root. */
  private resolve(p: string, forWrite = false): string {
    const clean = String(p).replace(/^\/+/, "");
    const isLore = clean === "lore" || clean.startsWith(LORE_PREFIX);
    if (isLore && forWrite) throw new Error("lore/ is read-only; write world files elsewhere");
    const root = isLore ? this.loreDir : this.worldDir;
    const rel = isLore ? clean.slice(LORE_PREFIX.length - 1).replace(/^\/+/, "") : clean;
    const full = path.resolve(root, rel);
    const back = path.relative(root, full);
    if (back.startsWith("..") || path.isAbsolute(back)) throw new Error(`path escapes the world: ${p}`);
    return full;
  }

  private toVirtual(full: string): string {
    const inLore = path.relative(this.loreDir, full);
    if (!inLore.startsWith("..") && !path.isAbsolute(inLore)) return LORE_PREFIX + inLore.split(path.sep).join("/");
    return path.relative(this.worldDir, full).split(path.sep).join("/");
  }

  exists(p: string): boolean {
    return fs.existsSync(this.resolve(p));
  }

  read(p: string): string | null {
    const f = this.resolve(p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return null;
    return fs.readFileSync(f, "utf8");
  }

  write(p: string, content: string): string {
    const f = this.resolve(ensureMd(p), true);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, String(content).trimEnd() + "\n");
    return this.toVirtual(f);
  }

  append(p: string, text: string): string {
    const f = this.resolve(ensureMd(p), true);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    const prefix = fs.existsSync(f) && !fs.readFileSync(f, "utf8").endsWith("\n") ? "\n" : "";
    fs.appendFileSync(f, prefix + String(text).trimEnd() + "\n");
    return this.toVirtual(f);
  }

  /** Replace exactly one occurrence of `find` in a world file. */
  patch(p: string, find: string, replace: string): void {
    const f = this.resolve(p, true);
    if (!fs.existsSync(f)) throw new Error(`no such file: ${p}`);
    const src = fs.readFileSync(f, "utf8");
    const count = src.split(find).length - 1;
    if (count !== 1) throw new Error(`patch: expected exactly 1 match in ${p}, found ${count}`);
    fs.writeFileSync(f, src.replace(find, () => replace));
  }

  /** List files under a directory (recursive), as virtual paths. */
  ls(dir = ""): string[] {
    const start = this.resolve(dir);
    if (!fs.existsSync(start)) return [];
    const out: string[] = [];
    const walk = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        const full = path.join(d, e.name);
        if (e.isDirectory()) walk(full);
        else out.push(this.toVirtual(full));
      }
    };
    if (fs.statSync(start).isDirectory()) walk(start);
    else out.push(this.toVirtual(start));
    // Listing the world root also shows that lore exists.
    if (dir === "" ) out.push(...this.ls("lore"));
    return out;
  }

  /** Regex search over markdown, world + lore by default. */
  grep(pattern: string, opts: GrepOptions = {}): GrepHit[] {
    const re = new RegExp(pattern, opts.ignoreCase === false ? "" : "i");
    const max = opts.max ?? 40;
    const files = opts.dir !== undefined ? this.ls(opts.dir) : this.ls("");
    const hits: GrepHit[] = [];
    for (const file of files) {
      if (!/\.(md|txt)$/.test(file)) continue;
      const lines = (this.read(file) ?? "").split("\n");
      for (let i = 0; i < lines.length; i++) {
        if (re.test(lines[i])) {
          hits.push({ file, line: i + 1, text: lines[i].slice(0, 240) });
          if (hits.length >= max) return hits;
        }
      }
    }
    return hits;
  }

  /** Read one `## Heading` section of a markdown file (until the next ## heading). */
  section(p: string, heading: string): string | null {
    const src = this.read(p);
    if (src === null) return null;
    const lines = src.split("\n");
    const start = lines.findIndex((l) => /^##\s/.test(l) && l.replace(/^##\s+/, "").trim().toLowerCase() === heading.toLowerCase());
    if (start < 0) return null;
    let end = lines.length;
    for (let i = start + 1; i < lines.length; i++) if (/^##?\s/.test(lines[i])) { end = i; break; }
    return lines.slice(start + 1, end).join("\n").trim();
  }
}

function ensureMd(p: string): string {
  return /\.[a-z]+$/i.test(p) ? p : p + ".md";
}

/** Copy the pristine seed world into a fresh save. */
export function copyDir(src: string, dst: string): void {
  fs.cpSync(src, dst, { recursive: true });
}
