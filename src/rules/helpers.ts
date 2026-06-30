import { SEVERITY } from "../config.js";
import type { Doc, Finding, RuleId } from "../types.js";

/** Build a finding, pulling severity from the central SEVERITY map. */
export function finding(
  ruleId: RuleId,
  doc: Doc,
  message: string,
  line?: number,
): Finding {
  return {
    ruleId,
    severity: SEVERITY[ruleId],
    file: doc.relPath,
    line,
    message,
  };
}

/** A rule that examines a single document. */
export type DocRule = (doc: Doc) => Finding[];

/** Get the raw (unparsed) value text for a frontmatter key, or null. */
export function rawValue(rawLines: string[], key: string): string | null {
  for (const line of rawLines) {
    const m = new RegExp(`^${key}:\\s?(.*)$`).exec(line);
    if (m) return m[1];
  }
  return null;
}

export function isQuoted(v: string): boolean {
  const t = v.trim();
  return (
    (t.startsWith('"') && t.endsWith('"')) ||
    (t.startsWith("'") && t.endsWith("'"))
  );
}
