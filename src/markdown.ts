/**
 * Markdown link extraction with code stripping.
 *
 * The make-or-break for the link checker: fenced and inline code must be removed
 * BEFORE extracting links, or Sequelize arrays like [['order','ASC']] and the
 * `[[wikilink]]` examples in docs/README.md get flagged as dangling links.
 *
 * Code is blanked (replaced with spaces) rather than removed so line numbers and
 * column offsets stay accurate for diagnostics.
 */

export interface ExtractedLink {
  kind: "inline" | "wikilink" | "refdef";
  /** Raw destination/target text (before resolution). */
  target: string;
  /** 1-based line number. */
  line: number;
}

/** Replace fenced and inline code spans with same-length blanks, preserving line structure. */
export function stripCode(content: string): string {
  const lines = content.split("\n");
  let fence: { char: string; len: number } | null = null;

  const blanked = lines.map((line) => {
    if (fence) {
      const closeRe = new RegExp(`^\\s*\\${fence.char}{${fence.len},}\\s*$`);
      if (closeRe.test(line)) fence = null;
      return " ".repeat(line.length); // blank the whole fenced region (incl. fences)
    }
    const open = /^(\s*)(`{3,}|~{3,})/.exec(line);
    if (open) {
      const marker = open[2];
      fence = { char: marker[0], len: marker.length };
      return " ".repeat(line.length);
    }
    return stripInline(line);
  });

  return blanked.join("\n");
}

/** Blank inline code spans on a single line (CommonMark: opening/closing backtick runs of equal length). */
function stripInline(line: string): string {
  let out = "";
  let i = 0;
  while (i < line.length) {
    if (line[i] === "`") {
      let j = i;
      while (line[j] === "`") j++;
      const runLen = j - i;
      // Find a closing run of exactly runLen backticks.
      let k = j;
      let close = -1;
      while (k < line.length) {
        if (line[k] === "`") {
          let m = k;
          while (line[m] === "`") m++;
          if (m - k === runLen) {
            close = k;
            break;
          }
          k = m;
        } else {
          k++;
        }
      }
      if (close !== -1) {
        const end = close + runLen;
        out += " ".repeat(end - i);
        i = end;
        continue;
      }
    }
    out += line[i];
    i++;
  }
  return out;
}

const INLINE_LINK = /!?\[[^\]]*\]\(([^)]+)\)/g;
const WIKILINK = /\[\[([^\]\n]+)\]\]/g;
const REF_DEF = /^\s{0,3}\[[^\]]+\]:\s+(\S+)/;

/** Extract every link/destination from markdown, after stripping code. */
export function extractLinks(content: string): ExtractedLink[] {
  const stripped = stripCode(content);
  const lines = stripped.split("\n");
  const out: ExtractedLink[] = [];

  lines.forEach((line, idx) => {
    const lineNo = idx + 1;

    let m: RegExpExecArray | null;
    INLINE_LINK.lastIndex = 0;
    while ((m = INLINE_LINK.exec(line)) !== null) {
      out.push({ kind: "inline", target: cleanDest(m[1]), line: lineNo });
    }

    WIKILINK.lastIndex = 0;
    while ((m = WIKILINK.exec(line)) !== null) {
      out.push({ kind: "wikilink", target: m[1].trim(), line: lineNo });
    }

    const ref = REF_DEF.exec(line);
    if (ref)
      out.push({ kind: "refdef", target: cleanDest(ref[1]), line: lineNo });
  });

  return out;
}

/** Normalize an inline destination: unwrap <...>, drop a trailing "title". */
function cleanDest(raw: string): string {
  const t = raw.trim();
  if (t.startsWith("<")) {
    const end = t.indexOf(">");
    return end === -1 ? t.slice(1) : t.slice(1, end);
  }
  // `path "title"` or `path 'title'` -> path (paths with spaces use the <> form).
  return t.split(/\s+/)[0];
}
