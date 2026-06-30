/** Thin git helpers. All run from the repo root; failures degrade gracefully. */

import { execFileSync } from "node:child_process";
import { relative, resolve } from "node:path";

import { REPO_ROOT } from "./config.js";

function git(args: string[]): string {
  return execFileSync("git", args, {
    cwd: REPO_ROOT,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

/** Absolute paths of staged docs/*.md files (added/copied/modified). */
export function stagedDocPaths(): string[] {
  let out = "";
  try {
    out = git(["diff", "--cached", "--name-only", "--diff-filter=ACM"]);
  } catch {
    return [];
  }
  return out
    .split("\n")
    .filter(Boolean)
    .filter((p) => p.startsWith("docs/") && p.toLowerCase().endsWith(".md"))
    .map((p) => resolve(REPO_ROOT, p));
}

/** Read the STAGED content of a file (the bytes being committed), or null if not staged. */
export function readStagedBlob(absPath: string): string | null {
  const rel = relative(REPO_ROOT, absPath);
  try {
    return git(["show", `:${rel}`])
      .replace(/^﻿/, "")
      .replace(/\r\n/g, "\n");
  } catch {
    return null;
  }
}

/** docs/ paths deleted or renamed-away in the staged change (old paths). */
export function stagedRemovedDocPaths(): string[] {
  let out = "";
  try {
    // D = deleted, R = renamed (status line: "Rxxx<TAB>old<TAB>new").
    out = git(["diff", "--cached", "--name-status", "--diff-filter=DR"]);
  } catch {
    return [];
  }
  const removed: string[] = [];
  for (const line of out.split("\n").filter(Boolean)) {
    const parts = line.split("\t");
    const status = parts[0];
    const oldPath = parts[1];
    if (
      !oldPath ||
      !oldPath.startsWith("docs/") ||
      !oldPath.toLowerCase().endsWith(".md")
    )
      continue;
    if (status.startsWith("D") || status.startsWith("R")) removed.push(oldPath);
  }
  return removed;
}

/**
 * Last-commit date (YYYY-MM-DD) per file, following renames. One git call per file:
 * acceptable because staleness reporting is rare and off the hot path.
 */
export function lastCommitDate(absPath: string): string | null {
  const rel = relative(REPO_ROOT, absPath);
  try {
    const out = git([
      "log",
      "-1",
      "--follow",
      "--format=%cs",
      "--",
      rel,
    ]).trim();
    return out || null;
  } catch {
    return null;
  }
}

/** Stage paths (used by the precommit auto-regenerate of indexes). */
export function add(paths: string[]): void {
  if (!paths.length) return;
  git(["add", "--", ...paths]);
}
