/** Load knowledge documents into the typed Doc model. */

import { relative } from "node:path";

import { DOCS_ROOT, isReserved, REPO_ROOT, walkMarkdown } from "./config.js";
import { normalize, parseFrontmatter, readDoc } from "./frontmatter.js";
import { readStagedBlob, stagedDocPaths } from "./git.js";
import type { Doc } from "./types.js";

function toDoc(absPath: string, content: string): Doc {
  return {
    absPath,
    relPath: relative(REPO_ROOT, absPath),
    docId: relative(DOCS_ROOT, absPath).replace(/\.md$/i, ""),
    content,
    frontmatter: parseFrontmatter(content),
  };
}

/** Every non-reserved doc in docs/, read from the working tree. */
export function loadAllDocs(): Doc[] {
  return walkMarkdown(DOCS_ROOT)
    .filter((p) => !isReserved(p))
    .map((p) => toDoc(p, readDoc(p)));
}

/** Non-reserved staged docs, read from the STAGED blob (the bytes being committed). */
export function loadStagedDocs(): Doc[] {
  const docs: Doc[] = [];
  for (const abs of stagedDocPaths()) {
    if (isReserved(abs)) continue;
    const blob = readStagedBlob(abs);
    if (blob === null) continue; // staged then unstaged race; skip
    docs.push(toDoc(abs, normalize(blob)));
  }
  return docs;
}

/** Every .md in docs/ INCLUDING reserved (README/index) - for full-graph link checking. */
export function loadEveryMarkdown(): Doc[] {
  return walkMarkdown(DOCS_ROOT).map((p) => toDoc(p, readDoc(p)));
}
