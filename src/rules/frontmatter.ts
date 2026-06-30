/** Frontmatter rules: the required-field and value-safety checks. */

import { DESCRIPTION_MAX_LENGTH } from "../config.js";
import type { Doc, Finding } from "../types.js";
import { finding, isQuoted, rawValue } from "./helpers.js";

/** A raw scalar value that strict YAML (Obsidian, etc.) would misparse. */
function isYamlUnsafe(raw: string): boolean {
  if (isQuoted(raw)) return false;
  const v = raw.trim();
  if (v === "") return false;
  if (/: /.test(v)) return true; // unquoted colon-space => YAML reads a nested mapping
  if (/ #/.test(v)) return true; // space-hash => YAML inline comment
  if (/^[>|&*!%@`[\]{}]/.test(v)) return true; // leading indicator char
  return false;
}

export function frontmatterRules(doc: Doc): Finding[] {
  const out: Finding[] = [];
  const fm = doc.frontmatter;

  if (!fm.hadFrontmatter) {
    out.push(
      finding(
        "frontmatter-missing",
        doc,
        "no YAML frontmatter block (file must start with a --- type/description block)",
      ),
    );
    return out; // nothing else is parseable
  }

  for (const key of fm.duplicateKeys) {
    out.push(
      finding(
        "duplicate-frontmatter-key",
        doc,
        `duplicate frontmatter key "${key}" - the last value silently wins`,
        fm.keyLines[key],
      ),
    );
  }

  const type = fm.data.type;
  if (typeof type !== "string" || !type.trim()) {
    out.push(
      finding("type-missing", doc, "missing or empty `type`", fm.keyLines.type),
    );
  }

  // Archived docs are frozen and out of the active KB - they need `type` (for filtering)
  // but a description is optional; requiring it on hundreds of obsolete files is busywork.
  const inArchive = /(^|\/)archive\//.test(doc.relPath);

  const desc = fm.data.description;
  if (typeof desc !== "string" || !desc.trim()) {
    if (!inArchive)
      out.push(
        finding(
          "description-missing",
          doc,
          "missing or empty `description`",
          fm.keyLines.description,
        ),
      );
  } else if (desc.length > DESCRIPTION_MAX_LENGTH) {
    out.push(
      finding(
        "description-too-long",
        doc,
        `description is ${desc.length} chars (max ${DESCRIPTION_MAX_LENGTH}); keep it one sentence`,
        fm.keyLines.description,
      ),
    );
  }

  // Value safety + multiline, inspected from the raw lines.
  for (const key of ["type", "description"] as const) {
    const raw = rawValue(fm.rawLines, key);
    if (raw === null) continue;
    if (/^[|>]/.test(raw.trim())) {
      out.push(
        finding(
          "description-multiline",
          doc,
          `\`${key}\` uses a block scalar; keep it a single inline value`,
          fm.keyLines[key],
        ),
      );
    } else if (isYamlUnsafe(raw)) {
      out.push(
        finding(
          "value-yaml-unsafe",
          doc,
          `\`${key}\` value is not safe for strict YAML (quote it, or remove the colon/#)`,
          fm.keyLines[key],
        ),
      );
    }
  }

  return out;
}
