/**
 * `okf diagram [--check|--dry]` - render every diagram source under docs/ to a
 * sibling self-contained `.html` canvas. Two source formats share one model:
 * `*.diagram.md` (the okf-d DSL, preferred) and `*.diagram.json` (the raw
 * model). Mirrors how index generation works: write by default, `--check`
 * fails on drift (the precommit gate), `--dry` previews. Sources are the
 * truth; generated files carry a marker first line.
 */

import { existsSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, join, relative } from "node:path";

import { DOCS_ROOT, IGNORED_DIRS, REPO_ROOT } from "../config.js";
import { parseFrontmatter } from "../frontmatter.js";
import { parseDiagramMd } from "./dsl.js";
import { emitDiagramMd, emitHazards } from "./emit.js";
import { renderDiagramHtml } from "./template.js";
import type { DiagramModel } from "./types.js";
import { validateDiagram } from "./validate.js";

export type DiagramMode = "write" | "check" | "dry";

export interface DiagramError {
  /** Repo-relative source path. */
  file: string;
  message: string;
}

export interface DiagramResult {
  /** Rendered (or would-render) targets, repo-relative. */
  built: string[];
  /** Targets whose on-disk content differs from the render (check/dry). */
  stale: string[];
  errors: DiagramError[];
  sources: number;
}

/** Recursively collect all diagram sources (.diagram.md / .diagram.json). */
export function walkDiagramSources(dir: string): string[] {
  const out: string[] = [];
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      out.push(...walkDiagramSources(full));
    } else {
      const lower = entry.name.toLowerCase();
      if (lower.endsWith(".diagram.json") || lower.endsWith(".diagram.md")) out.push(full);
    }
  }
  return out;
}

export function targetPathFor(sourcePath: string): string {
  return sourcePath.replace(/\.(json|md)$/i, ".html");
}

/** Parse a source file into a model, or report why it cannot be. */
function loadModel(src: string, errors: DiagramError[], rel: string): DiagramModel | null {
  const content = readFileSync(src, "utf8");
  if (src.toLowerCase().endsWith(".json")) {
    try {
      return JSON.parse(content) as DiagramModel;
    } catch (e) {
      errors.push({ file: rel, message: `invalid JSON - ${(e as Error).message}` });
      return null;
    }
  }
  const fm = parseFrontmatter(content);
  const render = fm.data.render;
  if (render !== undefined && render !== "canvas" && render !== "doc") {
    errors.push({ file: rel, message: `render: "${String(render)}" is not canvas or doc` });
    return null;
  }
  const fmLines = fm.hadFrontmatter ? fm.rawLines.length + 2 : 0;
  const parsed = parseDiagramMd(fm.body, fmLines, { render: render as "canvas" | "doc" });
  for (const msg of parsed.errors) errors.push({ file: rel, message: msg });
  return parsed.model;
}

export function buildDiagrams(
  mode: DiagramMode = "write",
  root: string = DOCS_ROOT,
): DiagramResult {
  const res: DiagramResult = { built: [], stale: [], errors: [], sources: 0 };
  const byTarget = new Map<string, string>();
  for (const src of walkDiagramSources(root)) {
    res.sources++;
    const rel = relative(REPO_ROOT, src);
    const target = targetPathFor(src);
    const clash = byTarget.get(target);
    if (clash) {
      res.errors.push({
        file: rel,
        message: `renders to the same target as ${relative(REPO_ROOT, clash)} - keep one source format`,
      });
      continue;
    }
    byTarget.set(target, src);

    const model = loadModel(src, res.errors, rel);
    if (!model) continue;
    const issues = validateDiagram(model);
    if (issues.length) {
      for (const i of issues) res.errors.push({ file: rel, message: i.message });
      continue;
    }
    const html = renderDiagramHtml(model, basename(src));
    const relTarget = relative(REPO_ROOT, target);
    const current = existsSync(target) ? readFileSync(target, "utf8") : null;
    if (current === html) continue; // up to date
    res.stale.push(relTarget);
    if (mode === "write") {
      writeFileSync(target, html);
      res.built.push(relTarget);
    }
  }
  return res;
}

/** Key-order-independent deep serialization, for round-trip equality. */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return "[" + v.map(canonical).join(",") + "]";
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return (
      "{" +
      Object.keys(o)
        .sort()
        .map((k) => JSON.stringify(k) + ":" + canonical(o[k]))
        .join(",") +
      "}"
    );
  }
  return JSON.stringify(v);
}

/**
 * Convert every `*.diagram.json` source to the compact `*.diagram.md` DSL.
 * Round-trip guarded: the emitted source is re-parsed and deep-compared to the
 * original model, and nothing is written unless they match exactly.
 */
export function convertJsonToDsl(root: string = DOCS_ROOT): {
  converted: string[];
  errors: DiagramError[];
} {
  const res = { converted: [] as string[], errors: [] as DiagramError[] };
  for (const src of walkDiagramSources(root)) {
    if (!src.toLowerCase().endsWith(".json")) continue;
    const rel = relative(REPO_ROOT, src);
    const target = src.replace(/\.json$/i, ".md");
    if (existsSync(target)) {
      res.errors.push({ file: rel, message: `${relative(REPO_ROOT, target)} already exists` });
      continue;
    }
    let model: DiagramModel;
    try {
      model = JSON.parse(readFileSync(src, "utf8")) as DiagramModel;
    } catch (e) {
      res.errors.push({ file: rel, message: `invalid JSON - ${(e as Error).message}` });
      continue;
    }
    const issues = validateDiagram(model);
    if (issues.length) {
      for (const i of issues) res.errors.push({ file: rel, message: i.message });
      continue;
    }
    for (const h of emitHazards(model))
      res.errors.push({ file: rel, message: `unsafe text - ${h}` });
    if (res.errors.some((e) => e.file === rel)) continue;

    const description = `Diagram source (converted from ${basename(src)}).`;
    const md = emitDiagramMd(model, description);
    const fm = parseFrontmatter(md);
    const back = parseDiagramMd(fm.body, fm.rawLines.length + 2, {
      render: model.render === "doc" ? "doc" : "canvas",
    });
    if (back.errors.length) {
      for (const m of back.errors)
        res.errors.push({ file: rel, message: `round-trip parse: ${m}` });
      continue;
    }
    if (canonical(back.model) !== canonical(model)) {
      res.errors.push({
        file: rel,
        message:
          "round-trip mismatch - the emitted DSL does not reproduce the model; not converted",
      });
      continue;
    }
    writeFileSync(target, md);
    unlinkSync(src);
    res.converted.push(relative(REPO_ROOT, target));
  }
  return res;
}
