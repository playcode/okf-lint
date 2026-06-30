/** Resolve cross-links and report dangling ones. */

import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import { DOCS_ROOT, REPO_ROOT, SEVERITY } from "./config.js";
import { extractLinks } from "./markdown.js";
import type { Doc, Finding } from "./types.js";

export interface Resolution {
  /** Skip checking (external scheme, same-page anchor, empty). */
  skip: boolean;
  resolvedAbs?: string;
  exists?: boolean;
}

/**
 * Resolve a link target to an absolute path and whether it exists.
 *
 * Roots: `/x` = repo root; `./` `../` = relative to the linking file; `[[x]]` =
 * docs root + `.md`. Same-page anchors, `#Lnnn` line refs, and URL schemes
 * (http/mailto/tel/...) are skipped. Out-of-docs targets (into code) are verified
 * on the real filesystem per the locked decision.
 */
export function resolveTarget(
  rawTarget: string,
  kind: "inline" | "wikilink" | "refdef",
  fromAbs: string,
): Resolution {
  let target = rawTarget.trim();
  if (!target) return { skip: true };

  if (kind === "wikilink") {
    target = target.split("|")[0].split("#")[0].trim(); // strip Obsidian alias + anchor
    if (!target) return { skip: true };
    const rel = /\.md$/i.test(target) ? target : `${target}.md`;
    const abs = join(DOCS_ROOT, rel);
    return { skip: false, resolvedAbs: abs, exists: existsSync(abs) };
  }

  // Strip a fragment / line-ref. A bare "#frag" is a same-page anchor -> skip.
  const hash = target.indexOf("#");
  if (hash === 0) return { skip: true };
  if (hash > 0) target = target.slice(0, hash);
  if (!target) return { skip: true };

  // URL schemes (http:, https:, mailto:, tel:, ...). A relative path has no scheme.
  if (/^[a-z][a-z0-9+.-]*:/i.test(target)) return { skip: true };

  const abs = target.startsWith("/")
    ? join(REPO_ROOT, target)
    : resolve(dirname(fromAbs), target);
  return { skip: false, resolvedAbs: abs, exists: existsSync(abs) };
}

/** Report dangling links across the given docs. Severity comes from SEVERITY (warning in v1). */
export function lintLinks(docs: Doc[]): Finding[] {
  const out: Finding[] = [];
  for (const doc of docs) {
    for (const link of extractLinks(doc.content)) {
      const r = resolveTarget(link.target, link.kind, doc.absPath);
      if (r.skip || r.exists) continue;
      out.push({
        ruleId: "link-dangling",
        severity: SEVERITY["link-dangling"],
        file: doc.relPath,
        line: link.line,
        message: `dangling link: ${link.target}`,
      });
    }
  }
  return out;
}
