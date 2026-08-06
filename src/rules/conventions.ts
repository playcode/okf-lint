/** Soft-convention rules: taxonomy, status lifecycle, structure. All warnings. */

import { inferType, STATUS_ENUM, TYPE_TAXONOMY } from "../config.js";
import { stripCode } from "../markdown.js";
import type { Doc, Finding } from "../types.js";
import { finding } from "./helpers.js";

export function conventionRules(doc: Doc): Finding[] {
  const out: Finding[] = [];
  const fm = doc.frontmatter;
  if (!fm.hadFrontmatter) return out;

  const type = typeof fm.data.type === "string" ? fm.data.type : "";
  const status = typeof fm.data.status === "string" ? fm.data.status : "";

  // Unknown type: tolerated by OKF, nudged here.
  if (type && !TYPE_TAXONOMY.has(type)) {
    out.push(
      finding(
        "type-unknown",
        doc,
        `type "${type}" is not in the taxonomy (use a known kind, or accept the warning)`,
        fm.keyLines.type,
      ),
    );
  }

  // filename/type mismatch only when BOTH are known taxonomy kinds (a misfiled doc).
  if (type && TYPE_TAXONOMY.has(type)) {
    const expected = inferType(doc.absPath);
    if (expected !== type) {
      out.push(
        finding(
          "filename-type-mismatch",
          doc,
          `type "${type}" but the path implies "${expected}"`,
          fm.keyLines.type,
        ),
      );
    }
  }

  // status enum.
  if (status && !STATUS_ENUM.has(status)) {
    out.push(
      finding(
        "status-invalid",
        doc,
        `status "${status}" is not one of ${[...STATUS_ENUM].join(", ")}`,
        fm.keyLines.status,
      ),
    );
  }

  // archive/ docs should carry a lifecycle status (archived, or superseded if applicable).
  if (/(^|\/)archive\//.test(doc.relPath) && status !== "archived" && status !== "superseded") {
    out.push(
      finding(
        "archive-status-missing",
        doc,
        "doc under archive/ should set `status: archived` (or `superseded`)",
      ),
    );
  }

  // ADR whose body declares it superseded but frontmatter does not.
  if (
    inferType(doc.absPath) === "adr" &&
    /^\s*(status:\s*)?superseded\b/im.test(fm.body) &&
    status !== "superseded"
  ) {
    out.push(
      finding(
        "adr-superseded-unmarked",
        doc,
        'ADR body says "Superseded" but frontmatter `status` is not `superseded`',
      ),
    );
  }

  // Multiple H1s muddy the derived title. Count on the code-stripped body:
  // `# comment` lines inside fenced bash blocks are not headings.
  const h1Count = (stripCode(fm.body).match(/^#\s+/gm) ?? []).length;
  if (h1Count > 1) {
    out.push(finding("multiple-h1", doc, `${h1Count} H1 headings; a doc should have exactly one`));
  }

  return out;
}
