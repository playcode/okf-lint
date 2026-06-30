/** Report docs by git last-commit date (staleness), derived not stored. */

import { loadAllDocs } from "./doc.js";
import { lastCommitDate } from "./git.js";

export interface StaleEntry {
  file: string;
  date: string | null;
  ageDays: number | null;
}

const DAY_MS = 86_400_000;

/**
 * Docs whose last commit is older than `days`, oldest first. One `git log --follow`
 * per file: acceptable because staleness is informational and off the commit hot path.
 * `now` is injectable for deterministic tests.
 */
export function staleDocs(days: number, now: Date = new Date()): StaleEntry[] {
  const out: StaleEntry[] = [];
  for (const doc of loadAllDocs()) {
    const date = lastCommitDate(doc.absPath);
    if (!date) continue; // uncommitted / unknown: not "stale", just untracked
    const ageDays = Math.floor(
      (now.getTime() - new Date(date).getTime()) / DAY_MS,
    );
    if (ageDays > days) out.push({ file: doc.relPath, date, ageDays });
  }
  return out.sort((a, b) => (b.ageDays ?? 0) - (a.ageDays ?? 0));
}
