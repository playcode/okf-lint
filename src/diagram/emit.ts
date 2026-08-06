/**
 * Model -> okf-d DSL source. The inverse of dsl.ts, used by
 * `okf diagram --to-dsl` to migrate verbose `*.diagram.json` sources to the
 * compact markdown form (typically ~2.5x fewer characters, and far friendlier
 * to read or patch than nested JSON).
 *
 * Edges are grouped under the section that owns their `from` node, so related
 * arrows sit next to the boxes they connect.
 */

import type { DiagramEdge, DiagramModel, DiagramNode, DocListItem, LegendItem } from "./types.js";

/** Same slug rule as the DSL parser, so `id:` can be omitted when it matches. */
function slugify(label: string): string {
  return (
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "section"
  );
}

function bracket(n: {
  role?: string;
  wide?: boolean;
  span?: boolean;
  nudge?: [number, number];
}): string {
  const parts: string[] = [];
  if (n.role) parts.push(n.role);
  if (n.wide) parts.push("wide");
  if (n.span) parts.push("span");
  if (n.nudge) parts.push(`nudge=${n.nudge[0]},${n.nudge[1]}`);
  return parts.length ? `[${parts.join(" ")}]` : "";
}

/**
 * `|` is escaped so it cannot read as the line separator; text carrying
 * meaningful leading/trailing spaces gets a `\` prefix so the parser keeps it
 * verbatim instead of trimming.
 */
function esc(t: string): string {
  const piped = t.replace(/\|/g, "\\|");
  return piped !== piped.trim() ? "\\" + piped : piped;
}

function nameAndLines(name: string, lines?: string[]): string {
  return [name, ...(lines || [])].map(esc).join(" | ");
}

/** Text that would change meaning when re-parsed. */
export function emitHazards(model: DiagramModel): string[] {
  const bad: string[] = [];
  const walk = (n: DiagramNode, where: string): void => {
    // anonymous fields are emitted with a "- " prefix, which the parser tests
    // before the id pattern, so "- uid: UUID" is unambiguous
    if (n.kind === "cluster" && n.heading.includes('"'))
      bad.push(`${where}: cluster heading contains a quote`);
    if (n.kind === "box" || n.kind === "inst")
      for (const t of [n.name, ...(n.lines || [])])
        if (t.startsWith("\\")) bad.push(`${where}/${n.id}: text starts with a backslash`);
    if ("children" in n) for (const c of n.children) walk(c, where);
  };
  for (const s of model.sections) walk(s.body, s.id);
  return bad;
}

function emitNode(n: DiagramNode, depth: number, out: string[]): void {
  const pad = "  ".repeat(depth);
  switch (n.kind) {
    case "box":
      out.push(`${pad}${n.id}${bracket(n)}: ${nameAndLines(n.name, n.lines)}`);
      return;
    case "inst":
      out.push(`${pad}inst ${n.id}${bracket(n)}: ${nameAndLines(n.name, n.lines)}`);
      return;
    case "table":
      out.push(`${pad}table ${n.id}${bracket(n)}: ${esc(n.name)}`);
      for (const f of n.fields) out.push(`${pad}  ${f.id ? `${f.id}: ${f.text}` : `- ${f.text}`}`);
      return;
    case "spacer":
      out.push(`${pad}spacer`);
      return;
    case "note":
    case "warn":
      out.push(`${pad}${n.kind}: ${n.text}`);
      return;
    case "sublabel":
      out.push(`${pad}sub: ${n.text}`);
      return;
    case "panel":
      out.push(`${pad}panel:`);
      for (const c of n.children) emitNode(c, depth + 1, out);
      return;
    case "cluster": {
      const sub = n.sub ? ` (${n.sub})` : "";
      const layout = n.layout ? ` ${n.layout}` : "";
      out.push(`${pad}cluster "${n.heading}"${sub}${layout}:`);
      for (const c of n.children) emitNode(c, depth + 1, out);
      return;
    }
    case "group": {
      const gap = n.gap != null ? `(${n.gap})` : "";
      out.push(`${pad}${n.layout}${gap}:`);
      for (const c of n.children) emitNode(c, depth + 1, out);
      return;
    }
  }
}

function emitEdge(e: DiagramEdge): string {
  const arrowRole = e.role && e.role !== "fk" ? `-${e.role}->` : e.role === "fk" ? "-.->" : "->";
  const arrow = (e.dir === "both" ? "<" : "") + arrowRole;
  const sides = e.ex || e.en ? ` @${e.ex || "."}${e.en || ""}` : "";
  const label = e.label ? ` : ${e.label}` : "";
  return `  ${e.from} ${arrow} ${e.to}${sides}${label}`;
}

function emitLegend(items: LegendItem[]): string {
  return (
    "legend: " + items.map((i) => `${i.line ? i.line : i.role || "gray"}=${i.text}`).join(", ")
  );
}

function emitDocBlocks(blocks: NonNullable<DiagramModel["outro"]>, out: string[]): void {
  const list = (items: DocListItem[], depth: number, ordered?: boolean): void => {
    for (const it of items) {
      out.push(`${"   ".repeat(depth)}${ordered && depth === 0 ? "1." : "-"} ${it.text}`);
      if (it.sub?.length) list(it.sub, depth + 1);
    }
  };
  for (const b of blocks) {
    switch (b.kind) {
      case "p":
        out.push(b.text, "");
        break;
      case "h3":
        out.push(`### ${b.text}`, "");
        break;
      case "h4":
        out.push(`#### ${b.text}`, "");
        break;
      case "quote":
        out.push(`> ${b.text}`, "");
        break;
      case "hr":
        out.push("---", "");
        break;
      case "code":
        out.push("```" + (b.lang || ""), ...b.text.split("\n"), "```", "");
        break;
      case "ul":
        list(b.items, 0, b.ordered);
        out.push("");
        break;
      case "dtable":
        out.push(`| ${b.header.join(" | ")} |`);
        out.push(`|${b.header.map(() => "---").join("|")}|`);
        for (const r of b.rows) out.push(`| ${r.join(" | ")} |`);
        out.push("");
        break;
    }
  }
}

/** Render a model as a complete `*.diagram.md` source (frontmatter included). */
export function emitDiagramMd(model: DiagramModel, description: string): string {
  // map every node id to the section that owns it, so edges land near their boxes
  const sectionOf = new Map<string, number>();
  model.sections.forEach((sec, i) => {
    const walk = (n: DiagramNode): void => {
      if (n.kind === "box" || n.kind === "inst") sectionOf.set(n.id, i);
      else if (n.kind === "table") {
        sectionOf.set(n.id, i);
        sectionOf.set(`${n.id}__h`, i);
        for (const f of n.fields) if (f.id) sectionOf.set(f.id, i);
      }
      if ("children" in n) n.children.forEach(walk);
    };
    walk(sec.body);
  });
  const perSection: DiagramEdge[][] = model.sections.map(() => []);
  for (const e of model.edges) {
    const idx = sectionOf.get(e.from) ?? sectionOf.get(e.to) ?? 0;
    perSection[idx].push(e);
  }

  const out: string[] = [];
  out.push("---", "type: diagram", `description: ${description}`);
  if (model.render === "doc") out.push("render: doc");
  out.push("---", "");
  out.push(`# ${model.title}`, "");
  if (model.caption) out.push(model.caption, "");
  if (model.intro?.length) emitDocBlocks(model.intro, out);

  model.sections.forEach((sec, i) => {
    if (sec.prose?.length) emitDocBlocks(sec.prose, out);
    out.push("```okf-d");
    out.push(`section: ${sec.label}`);
    if (slugify(sec.label) !== sec.id) out.push(`id: ${sec.id}`);
    if (sec.nav) out.push(`nav: ${sec.nav}`);
    if (i === 0 && model.legend?.length) out.push("", emitLegend(model.legend));
    out.push("");

    // a colS wrapper around several children is what the parser re-creates
    const body = sec.body;
    const tops =
      body.kind === "group" && body.layout === "colS" && body.children.length > 1 && !body.gap
        ? body.children
        : [body];
    for (const n of tops) emitNode(n, 0, out);

    const edges = perSection[i];
    if (edges.length) {
      out.push("", "edges:");
      for (const e of edges) out.push(emitEdge(e));
    }
    out.push("```", "");
  });
  if (model.outro?.length) emitDocBlocks(model.outro, out);
  return out
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/\n*$/, "\n");
}
