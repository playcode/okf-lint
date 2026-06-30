/** Auto-fix the mechanically-fixable findings. Strictly additive; never overwrites. */

import { writeFileSync } from "node:fs";

import { inferType } from "./config.js";
import { loadAllDocs } from "./doc.js";
import {
  insertKeyIfAbsent,
  parseFrontmatter,
  upsertType,
} from "./frontmatter.js";
import { regenerateIndexes } from "./index-gen.js";

export interface FixResult {
  typed: number;
  statusAdded: number;
  indexesWritten: number;
}

/**
 * - Stamp `type` (inferred from path) where missing.
 * - Add `status: archived` to archive/ docs that have NO status (never downgrades a
 *   present `superseded`, never overwrites).
 * - Regenerate index manifests.
 *
 * Descriptions are intentionally NOT auto-filled - they are human/agent prose.
 */
export function fix(): FixResult {
  let typed = 0;
  let statusAdded = 0;

  for (const doc of loadAllDocs()) {
    let content = doc.content;
    let fm = doc.frontmatter;
    let changed = false;

    if (!(typeof fm.data.type === "string" && fm.data.type.trim())) {
      content = upsertType(content, fm, inferType(doc.absPath));
      fm = parseFrontmatter(content);
      typed++;
      changed = true;
    }

    if (/(^|\/)archive\//.test(doc.relPath) && !("status" in fm.data)) {
      const out = insertKeyIfAbsent(content, fm, "status", "archived");
      if (out !== null) {
        content = out;
        statusAdded++;
        changed = true;
      }
    }

    if (changed) writeFileSync(doc.absPath, content);
  }

  const idx = regenerateIndexes("write");
  return { typed, statusAdded, indexesWritten: idx.changed.length };
}
