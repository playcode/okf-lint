/**
 * `okf diagram --fmt` - align box-line prefixes inside okf-d fences so sources
 * read with visual rhythm. Whitespace only: parse output is unchanged.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { relative } from "node:path";

import { DOCS_ROOT, REPO_ROOT } from "../config.js";
import { walkDiagramSources } from "./build.js";

const BOX_LINE = /^(\s+)([A-Za-z_][\w-]*(?:\[[^\]]*\])?):\s+(\S.*)$/;
const SKIP = /^(?:\s*)(?:table |inst |cluster |note:|warn:|sub:|section:|id:|nav:|legend:|edges:)/;

/** Align one contiguous run of box lines (same indent) on the colon column. */
function alignRun(
  run: { idx: number; indent: string; head: string; rest: string }[],
  out: string[],
): void {
  if (run.length < 2) return;
  const width = Math.max(...run.map((r) => r.head.length));
  for (const r of run) out[r.idx] = r.indent + (r.head + ":").padEnd(width + 1) + " " + r.rest;
}

export function formatDiagramSource(content: string): string {
  const lines = content.split("\n");
  let inFence = false;
  let run: { idx: number; indent: string; head: string; rest: string }[] = [];
  const flush = () => {
    alignRun(run, lines);
    run = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (t.startsWith("```")) {
      flush();
      inFence = t.startsWith("```okf-d")
        ? true
        : inFence && t !== "```"
          ? inFence
          : t.startsWith("```okf-d");
      if (t === "```") inFence = false;
      continue;
    }
    if (!inFence) continue;
    const m = BOX_LINE.exec(lines[i]);
    if (m && !SKIP.test(lines[i]) && !lines[i].includes("->")) {
      if (run.length && (run[0].indent !== m[1] || run[run.length - 1].idx !== i - 1)) flush();
      run.push({ idx: i, indent: m[1], head: m[2], rest: m[3].replace(/\s+\|/g, " |") });
    } else flush();
  }
  flush();
  return lines.join("\n");
}

export function fmtDiagrams(root: string = DOCS_ROOT): string[] {
  const changed: string[] = [];
  for (const src of walkDiagramSources(root)) {
    if (!src.toLowerCase().endsWith(".md")) continue;
    const before = readFileSync(src, "utf8");
    const after = formatDiagramSource(before);
    if (after !== before) {
      writeFileSync(src, after);
      changed.push(relative(REPO_ROOT, src));
    }
  }
  return changed;
}
