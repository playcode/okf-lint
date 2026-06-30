/** Generate and verify per-folder index.md manifests. */

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, relative } from "node:path";

import {
  collectDirs,
  DOCS_ROOT,
  GENERATED_MARKER,
  IGNORED_DIRS,
  isGeneratedMarker,
  isReserved,
  REPO_ROOT,
  shouldIndexDir,
} from "./config.js";
import { deriveTitle, parseFrontmatter, readDoc } from "./frontmatter.js";

export type IndexMode = "write" | "dry" | "check";

export interface IndexResult {
  changed: string[]; // repo-relative paths that differ from generation
  skipped: string[]; // repo-relative paths refused (not generated / hand-authored)
  dirs: number;
}

/** Build the manifest text for a single directory. */
export function buildIndex(dir: string): string {
  const entries = readdirSync(dir, { withFileTypes: true })
    .filter((e) => !e.name.startsWith("."))
    .sort((a, b) => a.name.localeCompare(b.name));

  const docLines: string[] = [];
  const subdirLines: string[] = [];

  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      const desc = describeSubdir(full);
      subdirLines.push(
        `* ${mdLink(`${entry.name}/`, `${entry.name}/`)}${desc ? ` - ${desc}` : ""}`,
      );
      continue;
    }
    if (!entry.name.toLowerCase().endsWith(".md") || isReserved(full)) continue;
    const fm = parseFrontmatter(readDoc(full));
    const title = deriveTitle(fm, full);
    const desc =
      typeof fm.data.description === "string" ? fm.data.description.trim() : "";
    docLines.push(`* ${mdLink(title, entry.name)}${desc ? ` - ${desc}` : ""}`);
  }

  const folderName = dir === DOCS_ROOT ? "docs" : basename(dir);
  const out: string[] = [GENERATED_MARKER, "", `# ${folderName}`, ""];
  if (docLines.length) out.push("## Documents", "", ...docLines, "");
  if (subdirLines.length) out.push("## Subdirectories", "", ...subdirLines, "");
  if (!docLines.length && !subdirLines.length) out.push("_(empty)_", "");
  return out.join("\n");
}

/** Build a markdown link, escaping the text and protecting a destination with spaces/parens. */
export function mdLink(text: string, href: string): string {
  const safeText = text.replace(/([\\[\]])/g, "\\$1");
  const safeHref = /[ ()<>]/.test(href)
    ? `<${href.replace(/[<>]/g, "")}>`
    : href;
  return `[${safeText}](${safeHref})`;
}

/** One-liner for a subdirectory: its README description, else blank. */
function describeSubdir(dir: string): string {
  for (const candidate of ["README.md", "readme.md"]) {
    try {
      const fm = parseFrontmatter(readDoc(join(dir, candidate)));
      const d = fm.data.description;
      if (typeof d === "string" && d.trim()) return d.trim();
    } catch {
      /* no readme */
    }
  }
  return "";
}

/** Find an existing index file in a dir, case-insensitively (catches INDEX.md on any FS). */
export function existingIndexFile(
  dir: string,
): { path: string; content: string } | null {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isFile() && /^index\.md$/i.test(entry.name)) {
      const path = join(dir, entry.name);
      return { path, content: readFileSync(path, "utf8") };
    }
  }
  return null;
}

/**
 * Regenerate (or check) every eligible folder's index.md.
 * Refuses to overwrite an index file that lacks the generated marker - this is the
 * guard against the case-insensitive INDEX.md/index.md collision that once
 * clobbered a hand-authored file.
 */
export function regenerateIndexes(
  mode: IndexMode,
  root: string = DOCS_ROOT,
): IndexResult {
  const dirs = collectDirs(root).filter((d) => shouldIndexDir(d, root));
  const changed: string[] = [];
  const skipped: string[] = [];

  for (const dir of dirs) {
    const existing = existingIndexFile(dir);
    if (
      existing &&
      !isGeneratedMarker(existing.content.split("\n", 1)[0] ?? "")
    ) {
      skipped.push(relative(REPO_ROOT, existing.path));
      continue;
    }
    const next = buildIndex(dir);
    if ((existing?.content ?? "") === next) continue;
    const target = existing?.path ?? join(dir, "index.md");
    changed.push(relative(REPO_ROOT, target));
    if (mode === "write") writeFileSync(target, next);
  }

  return { changed, skipped, dirs: dirs.length };
}
