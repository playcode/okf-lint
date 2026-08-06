/**
 * OKF Diagrams - source model types (S1: JSON model, no DSL yet).
 *
 * A `*.diagram.json` file holds one DiagramModel. `okf diagram` renders it to a
 * sibling self-contained `.html` canvas. Sources carry SEMANTIC roles and
 * authored STRUCTURE only - no colors, no sizes, no coordinates; the packaged
 * runtime owns theming (dark + light) and arrow routing.
 */

/** Semantic color roles. Themes map each role to concrete colors. */
export const DIAGRAM_ROLES = [
  "purple",
  "teal",
  "amber",
  "green",
  "red",
  "blue",
  "yellow",
  "gray",
] as const;
export type DiagramRole = (typeof DIAGRAM_ROLES)[number];

/** Layouts a group node may use. The browser does the reflow - no coordinates. */
export const DIAGRAM_LAYOUTS = [
  "row", // horizontal, center-aligned
  "rowT", // horizontal, top-aligned
  "rowS", // horizontal, center-aligned, no wrap (use with spacers)
  "rowW", // horizontal, wide gaps (labeled chains)
  "col", // vertical, left-aligned, roomy gap
  "colS", // vertical, stretched children
  "stack", // vertical, stretched, tight gap
  "grid2", // two-column grid
  "ranks", // vertical, centered - for layered trees (use rankrow children)
  "rankrow", // one rank of a layered tree, no wrap
] as const;
export type DiagramLayout = (typeof DIAGRAM_LAYOUTS)[number];

export const EDGE_SIDES = ["l", "r", "t", "b"] as const;
export type EdgeSide = (typeof EDGE_SIDES)[number];

export interface BoxNode {
  kind: "box";
  id: string;
  role?: DiagramRole;
  name: string;
  lines?: string[];
  /** Relax the max-width cap (long reference boxes). */
  wide?: boolean;
  /** In a grid2 parent: span both columns. */
  span?: boolean;
  /** Last-resort visual offset [dx, dy] px - survives reflow, arrows re-aim. */
  nudge?: [number, number];
}

/** Saturated instance box (concrete examples, worked instances). */
export interface InstNode {
  kind: "inst";
  id: string;
  role?: DiagramRole;
  name: string;
  lines?: string[];
  /** Last-resort visual offset [dx, dy] px - survives reflow, arrows re-aim. */
  nudge?: [number, number];
}

/** ER-style table card. Fields with an `id` can be edge endpoints (l/r exit). */
export interface TableNode {
  kind: "table";
  id: string;
  role?: DiagramRole;
  name: string;
  fields: { id?: string; text: string }[];
  /** Last-resort visual offset [dx, dy] px - survives reflow, arrows re-aim. */
  nudge?: [number, number];
}

export interface GroupNode {
  kind: "group";
  layout: DiagramLayout;
  /** Override the layout's default gap (px) - e.g. widen a corridor so labeled
   * arrows between columns have room for their chips. */
  gap?: number;
  children: DiagramNode[];
}

export interface ClusterNode {
  kind: "cluster";
  heading: string;
  sub?: string;
  layout?: DiagramLayout;
  children: DiagramNode[];
}

export interface PanelNode {
  kind: "panel";
  children: DiagramNode[];
}

export interface TextNode {
  kind: "sublabel" | "note" | "warn";
  text: string;
}

export interface SpacerNode {
  kind: "spacer";
}

export type DiagramNode =
  | BoxNode
  | InstNode
  | TableNode
  | GroupNode
  | ClusterNode
  | PanelNode
  | TextNode
  | SpacerNode;

export interface DiagramEdge {
  from: string;
  /** Same id as `from` draws a self-loop on the box's side (ex hint honored). */
  to: string;
  /** Color role, or "fk" for thin child->parent reference arrows. */
  role?: DiagramRole | "fk";
  /** "both" renders arrowheads on both ends (DSL: `a <-> b`). */
  dir?: "both";
  label?: string;
  /** Side hints when the automatic choice is not what you want. */
  ex?: EdgeSide;
  en?: EdgeSide;
}

/** Flowing document content (doc mode): paragraphs, bullet lists, data tables. */
export interface DocListItem {
  text: string;
  sub?: DocListItem[];
}

export type DocBlock =
  | { kind: "p"; text: string }
  | { kind: "h3"; text: string }
  | { kind: "h4"; text: string }
  | { kind: "quote"; text: string }
  | { kind: "hr" }
  | { kind: "code"; text: string; lang?: string }
  | { kind: "ul"; ordered?: boolean; items: DocListItem[] }
  | { kind: "dtable"; header: string[]; rows: string[][] };

export interface DiagramSection {
  id: string;
  label: string;
  /** Short toolbar button text; defaults to the section's ordinal + id. */
  nav?: string;
  /** Doc mode: flowing content rendered BEFORE this section's diagram body. */
  prose?: DocBlock[];
  body: DiagramNode;
}

export interface LegendItem {
  role?: DiagramRole;
  /** Line samples instead of a swatch: "flow" or "fk". */
  line?: "flow" | "fk";
  text: string;
}

export interface DiagramModel {
  title: string;
  caption?: string;
  /** "canvas" (default): infinite pan/zoom board. "doc": flowing page with prose. */
  render?: "canvas" | "doc";
  legend?: LegendItem[];
  /** Doc mode: lead content between the H1 and the first section. */
  intro?: DocBlock[];
  sections: DiagramSection[];
  edges: DiagramEdge[];
  /** Doc mode: flowing content after the last section. */
  outro?: DocBlock[];
}
