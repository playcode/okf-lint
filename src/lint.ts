/** Run document-level rules over a set of docs. */

import { docRules } from "./rules/registry.js";
import type { Doc, Finding } from "./types.js";

export function lintDocs(docs: Doc[]): Finding[] {
  const out: Finding[] = [];
  for (const doc of docs) {
    for (const rule of docRules) out.push(...rule(doc));
  }
  return out;
}
