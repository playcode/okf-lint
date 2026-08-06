/** The pre-commit hook entry: one process, all the staged-commit guards. */

import { resolve } from "node:path";

import { REPO_ROOT } from "./config.js";
import { buildDiagrams } from "./diagram/build.js";
import { loadEveryMarkdown, loadStagedDocs } from "./doc.js";
import { add, stagedRemovedDocPaths } from "./git.js";
import { regenerateIndexes } from "./index-gen.js";
import { lintDocs } from "./lint.js";
import { lintLinks, resolveTarget } from "./links.js";
import { extractLinks } from "./markdown.js";
import type { Finding } from "./types.js";

/**
 * Inbound-link breakage the staged check cannot see: when a doc is renamed/deleted,
 * links FROM untouched files now dangle. The hook scans the whole corpus for links
 * to the removed paths and warns (the only inbound case a pre-commit hook can cover;
 * full-graph integrity needs `okf links`).
 */
function reverseRenameFindings(removed: string[]): Finding[] {
  if (!removed.length) return [];
  const removedAbs = new Set(removed.map((p) => resolve(REPO_ROOT, p)));
  const out: Finding[] = [];
  for (const doc of loadEveryMarkdown()) {
    for (const link of extractLinks(doc.content)) {
      const r = resolveTarget(link.target, link.kind, doc.absPath);
      if (r.resolvedAbs && removedAbs.has(r.resolvedAbs)) {
        out.push({
          ruleId: "link-dangling",
          severity: "warning",
          file: doc.relPath,
          line: link.line,
          message: `inbound link to removed "${link.target}" - this rename/delete breaks it`,
        });
      }
    }
  }
  return out;
}

/** Returns all staged-commit findings. The caller prints + sets the exit code. */
export function precommit(): Finding[] {
  // 1. Keep generated indexes fresh and stage any that changed.
  const idx = regenerateIndexes("write");
  if (idx.changed.length) add(idx.changed);

  // 2. Keep generated diagram canvases fresh and stage any that changed.
  //    A broken diagram source is an error and blocks the commit.
  const dg = buildDiagrams("write");
  if (dg.built.length) add(dg.built);
  const diagramFindings: Finding[] = dg.errors.map((e) => ({
    ruleId: "diagram-invalid",
    severity: "error",
    file: e.file,
    message: e.message,
  }));

  // 3. Validate staged docs (outbound) + inbound links to removed docs.
  const staged = loadStagedDocs();
  return [
    ...diagramFindings,
    ...lintDocs(staged),
    ...lintLinks(staged),
    ...reverseRenameFindings(stagedRemovedDocPaths()),
  ];
}
