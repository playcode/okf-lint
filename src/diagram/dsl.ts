/**
 * The okf-d DSL - compact, agent-friendly diagram sources in markdown.
 *
 * A `*.diagram.md` file is an ordinary OKF doc (`type: diagram` frontmatter)
 * whose fenced ```okf-d blocks each hold ONE section. The markdown H1 is the
 * model title; prose paragraphs BEFORE the first fence become the caption
 * (prose after the first fence is an error until doc mode ships in S5).
 *
 * Inside a block (2-space indentation, `#` starts a full-line comment):
 *
 *   section: 1 - A request flow      # required, the section heading
 *   nav: 1-Flow                      # optional toolbar button text
 *   legend: purple=product, teal=service, flow=flow, fk=FK (child -> parent)
 *
 *   row:                             # containers: row rowT rowS rowW col colS
 *     user[purple]: User | clicks    #   stack grid2 ranks rankrow panel
 *     spacer                         # box:  id[role flags]: Name | line | line
 *   cluster "Storage" (pg 5432) row: #   flags: wide span - role optional
 *     pg[green]: Postgres | rows
 *   table T_acc[blue]: Account       # ER card; fields indented below
 *     f_acc_uid: uid: UUID PK        #   id: text  -> field usable as endpoint
 *     - name: string                 #   - text    -> anonymous field
 *   inst i_acc[blue]: Account 1      # saturated instance box
 *   note: reads left to right        # note / warn / sub one-liners
 *
 *   edges:
 *     user -> api : HTTPS            # plain arrow, optional ` : label`
 *     api -teal-> queue              # colored arrow: -<role>->
 *     f_proj -.-> f_acc              # thin FK arrow
 *     worker -green-> pg @bt : PUT   # side hints @<exit><enter>, l r t b or .
 *
 * A block with several top-level nodes is wrapped in a stretched column (colS).
 * legend/edges may appear in any block; edges accumulate across blocks.
 */

import {
  DIAGRAM_LAYOUTS,
  DIAGRAM_ROLES,
  type ClusterNode,
  type DiagramEdge,
  type DiagramLayout,
  type DiagramModel,
  type DiagramNode,
  type DiagramRole,
  type DiagramSection,
  type DocBlock,
  type EdgeSide,
  type GroupNode,
  type LegendItem,
  type TableNode,
} from "./types.js";

const ROLE_SET = new Set<string>(DIAGRAM_ROLES);
const LAYOUT_SET = new Set<string>(DIAGRAM_LAYOUTS);
const ID_RE = /^[A-Za-z_][\w-]*$/;

export interface DslResult {
  model: DiagramModel | null;
  /** Parse errors with 1-based line numbers into the .md file. */
  errors: string[];
}

interface Line {
  /** 1-based line number in the whole file. */
  no: number;
  indent: number;
  text: string;
}

/**
 * Turn a run of markdown prose lines into DocBlocks (doc mode): paragraphs,
 * `- ` bullet lists, and `| a | b |` tables (a `|---|` separator row is
 * skipped). Headings inside prose flatten into paragraphs.
 */
function proseToBlocks(chunk: string[]): DocBlock[] {
  const out: DocBlock[] = [];
  let para: string[] = [];
  let table: { header: string[]; rows: string[][] } | null = null;
  let listRoot: import("./types.js").DocListItem[] | null = null;
  let listStack: { indent: number; items: import("./types.js").DocListItem[] }[] = [];
  let listOrdered = false;
  let quote: string[] | null = null;
  const flush = () => {
    if (para.length) out.push({ kind: "p", text: para.join(" ") });
    para = [];
    if (table) out.push({ kind: "dtable", header: table.header, rows: table.rows });
    table = null;
    if (listRoot) {
      const b: DocBlock = { kind: "ul", items: listRoot };
      if (listOrdered) (b as { ordered?: boolean }).ordered = true;
      out.push(b);
    }
    listRoot = null;
    listStack = [];
    if (quote) out.push({ kind: "quote", text: quote.join(" ") });
    quote = null;
  };
  let code: { lang: string; lines: string[] } | null = null;
  for (const rawLine of chunk) {
    if (code) {
      if (rawLine === "\u0000endcode") {
        out.push({
          kind: "code",
          text: code.lines.join("\n"),
          ...(code.lang ? { lang: code.lang } : {}),
        });
        code = null;
      } else code.lines.push(rawLine.startsWith("\u0000raw:") ? rawLine.slice(5) : rawLine);
      continue;
    }
    if (rawLine.startsWith("\u0000code:")) {
      flush();
      code = { lang: rawLine.slice(6), lines: [] };
      continue;
    }
    const t = rawLine.trim();
    if (!t) {
      flush();
      continue;
    }
    if (t.startsWith("|")) {
      if (para.length || listRoot || quote) flush();
      const cells = t
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((c) => c.trim());
      if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue; // separator row
      if (!table) table = { header: cells, rows: [] };
      else table.rows.push(cells);
      continue;
    }
    const lm = /^(\s*)(?:[-*]|\d+[.)])\s+(.*)$/.exec(rawLine);
    if (lm) {
      if (para.length || table || quote) flush();
      const indent = lm[1].length;
      if (!listRoot) {
        listRoot = [];
        listStack = [{ indent, items: listRoot }];
        listOrdered = /^\s*\d/.test(rawLine);
      }
      while (listStack.length > 1 && indent < listStack[listStack.length - 1].indent)
        listStack.pop();
      let top = listStack[listStack.length - 1];
      if (indent > top.indent && top.items.length) {
        const parent = top.items[top.items.length - 1];
        parent.sub = parent.sub || [];
        listStack.push({ indent, items: parent.sub });
        top = listStack[listStack.length - 1];
      }
      top.items.push({ text: lm[2].trim() });
      continue;
    }
    if (t === "---" || t === "***") {
      flush();
      out.push({ kind: "hr" });
      continue;
    }
    if (t.startsWith("> ")) {
      if (para.length || table || listRoot) flush();
      if (!quote) quote = [];
      quote.push(t.slice(2).trim());
      continue;
    }
    if (t.startsWith("#### ")) {
      flush();
      out.push({ kind: "h4", text: t.slice(5).trim() });
      continue;
    }
    if (t.startsWith("### ")) {
      flush();
      out.push({ kind: "h3", text: t.slice(4).trim() });
      continue;
    }
    if (table || listRoot || quote) flush();
    para.push(t.replace(/^#+\s+/, ""));
  }
  flush();
  return out;
}

export const PREVIEW_OPEN = "<!-- okf-d:preview -->";
export const PREVIEW_CLOSE = "<!-- /okf-d:preview -->";

export interface DslOptions {
  render?: "canvas" | "doc";
}

/** Parse a `*.diagram.md` body (frontmatter already stripped by the caller). */
export function parseDiagramMd(
  body: string,
  fmLineCount: number,
  opts: DslOptions = {},
): DslResult {
  const doc = opts.render === "doc";
  const errors: string[] = [];
  const lines = body.split("\n");
  const off = fmLineCount; // body line i (0-based) = file line i+off+1

  let title = "";
  const captionParts: string[] = [];
  const sections: DiagramSection[] = [];
  const edges: DiagramEdge[] = [];
  const legend: LegendItem[] = [];
  let pendingProse: string[] = []; // doc mode: prose lines since the last fence
  const intro: DocBlock[] = []; // doc mode: lead content before the first section

  let i = 0;
  let sawFence = false;
  while (i < lines.length) {
    const raw = lines[i];
    const t = raw.trim();
    if (t.startsWith("```okf-d")) {
      sawFence = true;
      const start = i + 1;
      let end = start;
      while (end < lines.length && lines[end].trim() !== "```") end++;
      if (end >= lines.length) {
        errors.push(`line ${start + off}: unclosed okf-d fence`);
        break;
      }
      const block: Line[] = [];
      for (let j = start; j < end; j++) {
        const btext = lines[j];
        const trimmed = btext.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const indentSpaces = btext.length - btext.trimStart().length;
        if (indentSpaces % 2 !== 0) {
          errors.push(`line ${j + 1 + off}: indentation must be a multiple of 2 spaces`);
          continue;
        }
        block.push({ no: j + 1 + off, indent: indentSpaces / 2, text: trimmed });
      }
      const before = sections.length;
      const isFirst = before === 0;
      parseBlock(block, sections, edges, legend, errors, doc);
      if (doc && sections.length > before && pendingProse.length) {
        const blocks = proseToBlocks(pendingProse);
        // lead content belongs to the PAGE, not to its first section
        if (blocks.length) {
          if (isFirst) intro.push(...blocks);
          else sections[sections.length - 1].prose = blocks;
        }
        pendingProse = [];
      }
      i = end + 1;
      continue;
    }
    if (t.startsWith("![")) {
      i++; // embedded preview image (e.g. the generated PNG) - not content
      continue;
    }
    if (t.startsWith("# ") && !t.startsWith("## ") && !title) title = t.slice(2).trim();
    else if (t.startsWith("```")) {
      const start = i + 1;
      let end = start;
      while (end < lines.length && lines[end].trim() !== "```") end++;
      if (doc) {
        // a non-okf-d fence in doc mode is a CODE BLOCK in the prose flow
        pendingProse.push("\u0000code:" + t.slice(3).trim());
        for (let j = start; j < end; j++) pendingProse.push("\u0000raw:" + lines[j]);
        pendingProse.push("\u0000endcode");
      } else {
        errors.push(
          `line ${i + 1 + off}: only okf-d fences are allowed in a canvas-mode diagram source`,
        );
      }
      i = end + 1;
      continue;
    } else if (doc) {
      pendingProse.push(raw);
    } else if (t && !t.startsWith("#")) {
      if (sawFence)
        errors.push(
          `line ${i + 1 + off}: prose after the first okf-d block needs doc mode (render: doc) - or move it into a note: / above the first block`,
        );
      else captionParts.push(t);
    }
    i++;
  }

  if (!title) errors.push("missing markdown H1 - it becomes the diagram title");
  if (!sections.length) errors.push("no okf-d blocks with a section: line found");
  if (errors.length) return { model: null, errors };

  const model: DiagramModel = { title, sections, edges };
  if (doc) {
    model.render = "doc";
    if (intro.length) model.intro = intro;
    const outro = proseToBlocks(pendingProse);
    if (outro.length) model.outro = outro;
  } else if (captionParts.length) model.caption = captionParts.join(" ");
  if (legend.length) model.legend = legend;
  return { model, errors };
}

function parseBracket(
  raw: string | undefined,
  no: number,
  errors: string[],
): { role?: DiagramRole; wide?: boolean; span?: boolean; nudge?: [number, number] } {
  const out: { role?: DiagramRole; wide?: boolean; span?: boolean; nudge?: [number, number] } = {};
  if (!raw) return out;
  for (const tok of raw.slice(1, -1).split(/\s+/).filter(Boolean)) {
    const nm = /^nudge=(-?\d+),(-?\d+)$/.exec(tok);
    if (nm) {
      out.nudge = [Number(nm[1]), Number(nm[2])];
      continue;
    }
    if (ROLE_SET.has(tok)) out.role = tok as DiagramRole;
    else if (tok === "wide") out.wide = true;
    else if (tok === "span") out.span = true;
    else
      errors.push(
        `line ${no}: unknown role/flag "${tok}" (roles: ${DIAGRAM_ROLES.join(" ")}; flags: wide span nudge=DX,DY)`,
      );
  }
  return out;
}

const PIPE_ESC = "\u0000";
/**
 * Split `Name | line | line`. Two escapes keep authored text intact:
 * `\|` is a literal pipe, and a segment starting with `\` is taken verbatim
 * (its leading/trailing spaces survive instead of being trimmed).
 */
function splitNameLines(rest: string): { name: string; lines?: string[] } {
  const parts = rest
    .replace(/\\\|/g, PIPE_ESC)
    .split(" | ")
    .map((s) => (s.startsWith("\\") ? s.slice(1) : s.trim()).split(PIPE_ESC).join("|"));
  const name = parts[0];
  return parts.length > 1 ? { name, lines: parts.slice(1) } : { name };
}

const EDGE_RE =
  /^(\S+)\s+(<?->|<?-\.->|<?-([a-z]+)->)\s+(\S+)(?:\s+@([lrtb.])([lrtb.])?)?(?:\s*:\s*(.+))?$/;

function parseEdgeLine(l: Line, edges: DiagramEdge[], errors: string[]): void {
  const m = EDGE_RE.exec(l.text);
  if (!m) {
    errors.push(
      `line ${l.no}: bad edge "${l.text}" (expected: from -> to | from -.-> to | from -role-> to | from <-> to, optional @<exit><enter> and : label)`,
    );
    return;
  }
  const [, from, rawArrow, roleTok, to, ex, en, label] = m;
  const e: DiagramEdge = { from, to };
  let arrow = rawArrow;
  if (arrow.startsWith("<")) {
    e.dir = "both";
    arrow = arrow.slice(1);
  }
  if (arrow === "-.->") e.role = "fk";
  else if (roleTok) {
    if (!ROLE_SET.has(roleTok)) {
      errors.push(`line ${l.no}: unknown edge role "${roleTok}"`);
      return;
    }
    e.role = roleTok as DiagramRole;
  }
  if (ex && ex !== ".") e.ex = ex as EdgeSide;
  if (en && en !== ".") e.en = en as EdgeSide;
  if (label) e.label = label.trim();
  edges.push(e);
}

function parseLegendLine(rest: string, no: number, legend: LegendItem[], errors: string[]): void {
  for (const item of rest
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)) {
    const eq = item.indexOf("=");
    const key = eq === -1 ? item : item.slice(0, eq).trim();
    const text = eq === -1 ? item : item.slice(eq + 1).trim();
    if (key === "flow" || key === "fk") legend.push({ line: key, text });
    else if (ROLE_SET.has(key)) legend.push({ role: key as DiagramRole, text });
    else errors.push(`line ${no}: legend key "${key}" is not a role, "flow", or "fk"`);
  }
}

const CLUSTER_RE = /^cluster\s+"([^"]+)"(?:\s+\((.+)\))?(?:\s+([A-Za-z0-9]+))?:$/;
const TABLE_RE = /^table\s+([A-Za-z_][\w-]*)(\[[^\]]*\])?:\s*(.+)$/;
const INST_RE = /^inst\s+([A-Za-z_][\w-]*)(\[[^\]]*\])?:\s*(.+)$/;
const BOX_RE = /^([A-Za-z_][\w-]*)(\[[^\]]*\])?:\s*(.+)$/;
const FIELD_RE = /^([A-Za-z_][\w-]*):\s*(.+)$/;

function parseBlock(
  block: Line[],
  sections: DiagramSection[],
  edges: DiagramEdge[],
  legend: LegendItem[],
  errors: string[],
  doc = false,
): void {
  let sectionId = "";
  let sectionLabel = "";
  let nav: string | undefined;
  const topChildren: DiagramNode[] = [];
  // stack of open containers; each entry owns children at `indent + 1`
  const stack: { indent: number; children: DiagramNode[]; table?: TableNode }[] = [
    { indent: -1, children: topChildren },
  ];
  let edgeMode: number | null = null; // indent of the `edges:` line

  for (const l of block) {
    if (edgeMode !== null && l.indent > edgeMode) {
      parseEdgeLine(l, edges, errors);
      continue;
    }
    edgeMode = null;

    // pop containers we have dedented out of
    while (stack.length > 1 && l.indent <= stack[stack.length - 1].indent) stack.pop();
    const top = stack[stack.length - 1];
    if (l.indent !== top.indent + 1) {
      errors.push(`line ${l.no}: unexpected indentation`);
      continue;
    }

    // table fields live one level under an open table
    if (top.table) {
      if (l.text.startsWith("- ")) {
        top.table.fields.push({ text: l.text.slice(2).trim() });
        continue;
      }
      const fm = FIELD_RE.exec(l.text);
      if (fm) {
        top.table.fields.push({ id: fm[1], text: fm[2].trim() });
        continue;
      }
      errors.push(`line ${l.no}: bad table field (use "id: text" or "- text")`);
      continue;
    }

    // section-level keys (top of the block only)
    if (l.indent === 0) {
      const kv = /^(section|id|nav|legend|edges):\s*(.*)$/.exec(l.text);
      if (kv) {
        if (kv[1] === "section") {
          sectionLabel = kv[2].trim();
          if (!sectionId) sectionId = slugify(sectionLabel);
          continue;
        }
        if (kv[1] === "id") {
          sectionId = kv[2].trim();
          continue;
        }
        if (kv[1] === "nav") {
          nav = kv[2].trim();
          continue;
        }
        if (kv[1] === "legend") {
          parseLegendLine(kv[2], l.no, legend, errors);
          continue;
        }
        edgeMode = l.indent; // edges:
        continue;
      }
    }

    const node = parseNodeLine(l, errors);
    if (!node) continue;
    top.children.push(node.node);
    if (node.opens) stack.push({ indent: l.indent, children: node.opens, table: node.table });
  }

  if (!sectionLabel) {
    errors.push("okf-d block is missing its `section: <label>` line");
    return;
  }
  if (sections.some((s) => s.id === sectionId)) {
    errors.push(`duplicate section "${sectionLabel}" (id "${sectionId}")`);
    return;
  }
  if (!topChildren.length && !doc) {
    errors.push(`section "${sectionLabel}" has no nodes (empty sections need doc mode)`);
    return;
  }
  const body: DiagramNode =
    topChildren.length === 1
      ? topChildren[0]
      : { kind: "group", layout: "colS", children: topChildren };
  const section: DiagramSection = { id: sectionId, label: sectionLabel, body };
  if (nav) section.nav = nav;
  sections.push(section);
}

function parseNodeLine(
  l: Line,
  errors: string[],
): { node: DiagramNode; opens?: DiagramNode[]; table?: TableNode } | null {
  const t = l.text;
  if (t === "spacer") return { node: { kind: "spacer" } };
  const oneLiner = /^(note|warn|sub):\s*(.+)$/.exec(t);
  if (oneLiner) {
    const kind = oneLiner[1] === "sub" ? "sublabel" : (oneLiner[1] as "note" | "warn");
    return { node: { kind, text: oneLiner[2].trim() } };
  }
  if (t === "panel:") {
    const children: DiagramNode[] = [];
    return { node: { kind: "panel", children }, opens: children };
  }
  // container: "rowT:" or with a gap override "rowT(110):"
  const asLayout = /^([A-Za-z0-9]+)(?:\((\d+)\))?:$/.exec(t);
  if (asLayout && LAYOUT_SET.has(asLayout[1])) {
    const children: DiagramNode[] = [];
    const node: GroupNode = { kind: "group", layout: asLayout[1] as DiagramLayout, children };
    if (asLayout[2]) node.gap = Number(asLayout[2]);
    return { node, opens: children };
  }
  const cl = CLUSTER_RE.exec(t);
  if (cl) {
    if (cl[3] && !LAYOUT_SET.has(cl[3])) {
      errors.push(`line ${l.no}: unknown cluster layout "${cl[3]}"`);
      return null;
    }
    const children: DiagramNode[] = [];
    const node: ClusterNode = { kind: "cluster", heading: cl[1], children };
    if (cl[2]) node.sub = cl[2];
    if (cl[3]) node.layout = cl[3] as DiagramLayout;
    return { node, opens: children };
  }
  const tb = TABLE_RE.exec(t);
  if (tb) {
    const b = parseBracket(tb[2], l.no, errors);
    const node: TableNode = { kind: "table", id: tb[1], name: tb[3].trim(), fields: [] };
    if (b.role) node.role = b.role;
    if (b.nudge) node.nudge = b.nudge;
    return { node, opens: [], table: node };
  }
  const ins = INST_RE.exec(t);
  if (ins) {
    const b = parseBracket(ins[2], l.no, errors);
    const nl = splitNameLines(ins[3]);
    const node: DiagramNode = { kind: "inst", id: ins[1], name: nl.name };
    if (b.role) node.role = b.role;
    if (b.nudge) node.nudge = b.nudge;
    if (nl.lines) node.lines = nl.lines;
    return { node };
  }
  const bx = BOX_RE.exec(t);
  if (bx) {
    if (!ID_RE.test(bx[1])) {
      errors.push(`line ${l.no}: bad box id "${bx[1]}"`);
      return null;
    }
    const b = parseBracket(bx[2], l.no, errors);
    const nl = splitNameLines(bx[3]);
    const node: DiagramNode = { kind: "box", id: bx[1], name: nl.name };
    if (b.role) node.role = b.role;
    if (b.wide) node.wide = true;
    if (b.span) node.span = true;
    if (b.nudge) node.nudge = b.nudge;
    if (nl.lines) node.lines = nl.lines;
    return { node };
  }
  errors.push(`line ${l.no}: cannot parse "${t}"`);
  return null;
}

/** Stable section id from its label: "1 - A request flow" -> "1-a-request-flow". */
function slugify(label: string): string {
  return (
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "section"
  );
}
