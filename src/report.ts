/** Format findings for humans (grouped, colorized when sensible) and machines (--json). */

import type { Finding } from "./types.js";

const COLOR =
  Boolean(process.stdout.isTTY) && !process.env.NO_COLOR && !process.env.CI;

const c = {
  red: (s: string) => (COLOR ? `\x1b[31m${s}\x1b[0m` : s),
  yellow: (s: string) => (COLOR ? `\x1b[33m${s}\x1b[0m` : s),
  dim: (s: string) => (COLOR ? `\x1b[2m${s}\x1b[0m` : s),
  bold: (s: string) => (COLOR ? `\x1b[1m${s}\x1b[0m` : s),
};

export function counts(findings: Finding[]): {
  errors: number;
  warnings: number;
} {
  let errors = 0;
  let warnings = 0;
  for (const f of findings) f.severity === "error" ? errors++ : warnings++;
  return { errors, warnings };
}

/** Human report, one line per finding, sorted by file then line. Returns '' when clean. */
export function formatHuman(findings: Finding[]): string {
  if (!findings.length) return "";
  const sorted = [...findings].sort(
    (a, b) => a.file.localeCompare(b.file) || (a.line ?? 0) - (b.line ?? 0),
  );
  const lines = sorted.map((f) => {
    const tag = f.severity === "error" ? c.red("error") : c.yellow("warn ");
    const loc = c.dim(`${f.file}${f.line ? `:${f.line}` : ""}`);
    return `  ${tag} ${loc} ${c.bold(f.ruleId)} - ${f.message}`;
  });
  return lines.join("\n");
}

export function formatJson(findings: Finding[]): string {
  const { errors, warnings } = counts(findings);
  return JSON.stringify({ errors, warnings, findings }, null, 2);
}
