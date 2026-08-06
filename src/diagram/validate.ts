/**
 * Static validation of a DiagramModel - fail at build time, not in the browser.
 * Checks: unique ids, edges resolve, known kinds/layouts/roles/sides.
 */

import {
  DIAGRAM_LAYOUTS,
  DIAGRAM_ROLES,
  EDGE_SIDES,
  type DiagramModel,
  type DiagramNode,
} from "./types.js";

const ROLE_SET = new Set<string>(DIAGRAM_ROLES);
const LAYOUT_SET = new Set<string>(DIAGRAM_LAYOUTS);
const SIDE_SET = new Set<string>(EDGE_SIDES);
const NODE_KINDS = new Set([
  "box",
  "inst",
  "table",
  "group",
  "cluster",
  "panel",
  "sublabel",
  "note",
  "warn",
  "spacer",
]);

export interface DiagramIssue {
  message: string;
}

function walkNode(
  node: DiagramNode,
  path: string,
  ids: Map<string, string>,
  issues: DiagramIssue[],
): void {
  if (!node || typeof node !== "object" || typeof node.kind !== "string") {
    issues.push({ message: `${path}: node is not an object with a "kind"` });
    return;
  }
  if (!NODE_KINDS.has(node.kind)) {
    issues.push({ message: `${path}: unknown node kind "${node.kind}"` });
    return;
  }
  const addId = (id: string, where: string) => {
    if (!id) {
      issues.push({ message: `${where}: empty id` });
      return;
    }
    const prev = ids.get(id);
    if (prev) issues.push({ message: `${where}: duplicate id "${id}" (also at ${prev})` });
    else ids.set(id, where);
  };
  if (node.kind === "box" || node.kind === "inst" || node.kind === "table") {
    addId(node.id, `${path}(${node.kind})`);
    if (node.role !== undefined && !ROLE_SET.has(node.role))
      issues.push({ message: `${path}: unknown role "${node.role}" on "${node.id}"` });
    if (
      node.nudge !== undefined &&
      !(
        Array.isArray(node.nudge) &&
        node.nudge.length === 2 &&
        node.nudge.every((v) => typeof v === "number" && Math.abs(v) <= 200)
      )
    )
      issues.push({ message: `${path}: nudge must be [dx, dy] with |v| <= 200` });
    if (node.kind === "table") {
      for (const [i, f] of node.fields.entries()) if (f.id) addId(f.id, `${path}.fields[${i}]`);
    }
    return;
  }
  if (node.kind === "group" || node.kind === "cluster") {
    if (node.kind === "group" && !LAYOUT_SET.has(node.layout))
      issues.push({ message: `${path}: unknown layout "${node.layout}"` });
    if (node.kind === "group" && node.gap !== undefined && !(node.gap >= 0 && node.gap <= 400))
      issues.push({ message: `${path}: gap must be 0-400 px` });
    if (node.kind === "cluster" && node.layout !== undefined && !LAYOUT_SET.has(node.layout))
      issues.push({ message: `${path}: unknown cluster layout "${node.layout}"` });
    for (const [i, c] of node.children.entries())
      walkNode(c, `${path}.children[${i}]`, ids, issues);
    return;
  }
  if (node.kind === "panel") {
    for (const [i, c] of node.children.entries())
      walkNode(c, `${path}.children[${i}]`, ids, issues);
  }
  // sublabel / note / warn / spacer carry no ids
}

/** Validate a parsed model. Returns issues; empty = valid. */
export function validateDiagram(model: DiagramModel): DiagramIssue[] {
  const issues: DiagramIssue[] = [];
  if (!model || typeof model !== "object") return [{ message: "model is not an object" }];
  if (!model.title || typeof model.title !== "string")
    issues.push({ message: 'model: missing "title"' });
  if (!Array.isArray(model.sections) || model.sections.length === 0)
    issues.push({ message: 'model: "sections" must be a non-empty array' });
  if (!Array.isArray(model.edges)) issues.push({ message: 'model: "edges" must be an array' });
  if (model.render !== undefined && model.render !== "canvas" && model.render !== "doc")
    issues.push({ message: `model: render "${String(model.render)}" is not canvas or doc` });
  if (issues.length) return issues;

  const ids = new Map<string, string>();
  const sectionIds = new Set<string>();
  for (const [i, sec] of model.sections.entries()) {
    const where = `sections[${i}]`;
    if (!sec.id) issues.push({ message: `${where}: missing id` });
    else if (sectionIds.has(sec.id))
      issues.push({ message: `${where}: duplicate section id "${sec.id}"` });
    else sectionIds.add(sec.id);
    if (!sec.label) issues.push({ message: `${where}: missing label` });
    if (!sec.body) issues.push({ message: `${where}: missing body` });
    else walkNode(sec.body, `${where}.body`, ids, issues);
  }

  for (const [i, e] of model.edges.entries()) {
    const where = `edges[${i}]`;
    if (!ids.has(e.from))
      issues.push({ message: `${where}: "from" id "${e.from}" does not exist` });
    if (!ids.has(e.to)) issues.push({ message: `${where}: "to" id "${e.to}" does not exist` });
    if (e.role !== undefined && e.role !== "fk" && !ROLE_SET.has(e.role))
      issues.push({ message: `${where}: unknown edge role "${e.role}"` });
    if (e.dir !== undefined && e.dir !== "both")
      issues.push({ message: `${where}: dir must be "both" when present` });
    if (e.ex !== undefined && !SIDE_SET.has(e.ex))
      issues.push({ message: `${where}: unknown exit side "${e.ex}"` });
    if (e.en !== undefined && !SIDE_SET.has(e.en))
      issues.push({ message: `${where}: unknown enter side "${e.en}"` });
  }

  if (model.legend) {
    for (const [i, item] of model.legend.entries()) {
      if (item.role !== undefined && !ROLE_SET.has(item.role))
        issues.push({ message: `legend[${i}]: unknown role "${item.role}"` });
      if (item.line !== undefined && item.line !== "flow" && item.line !== "fk")
        issues.push({ message: `legend[${i}]: unknown line kind "${item.line}"` });
    }
  }
  return issues;
}
