/**
 * What the PLAYER may see of a world document. Documents mix public
 * description with DM-only material (Secrets sections, clue ids, DCs). The
 * CLI's /where, the web UI's "Here" panel and the referee all go through this.
 */
const DM_ONLY_HEADING = /^#{1,6}\s*(secrets?|dm[\s-]*(only|notes?)|gm[\s-]*notes?|hidden|spoilers?)\b/i;
const DROP_SECTIONS = /^#{1,6}\s*(log|memory|knows|secrets?|wants|fears)\b/i;

export function publicText(doc: string | null | undefined, opts: { keepLog?: boolean } = {}): string {
  if (!doc) return "";
  const body = doc.replace(/^---\n[\s\S]*?\n---\s*/, "");
  const out: string[] = [];
  let skipping = false;
  for (const line of body.split("\n")) {
    if (/^#{1,6}\s/.test(line)) {
      skipping = DM_ONLY_HEADING.test(line) || (!opts.keepLog && DROP_SECTIONS.test(line));
      if (skipping) continue;
    }
    if (skipping) continue;
    out.push(
      line
        .replace(/\s*\((?:[^()]*\b(?:clue|DC|L\d|layer)\b[^()]*)\)/gi, "") // "(clue `x`)", "(tech DC 12 ...)", "(halden-ito L2)"
        .replace(/`[a-z0-9-]+`/g, "")
        .replace(/\b(?:tech|wits|body|reflex|nerve|charm)\s+DC\s*\d+[^.;)]*/gi, "")
        .replace(/\s{2,}/g, " ")
        .trimEnd(),
    );
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
