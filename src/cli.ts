#!/usr/bin/env node
/** okf - linter for the OKF-style docs/ knowledge base. */

import { loadAllDocs, loadEveryMarkdown, loadStagedDocs } from "./doc.js";
import { fix } from "./fix.js";
import { regenerateIndexes, type IndexMode } from "./index-gen.js";
import { lintDocs } from "./lint.js";
import { lintLinks } from "./links.js";
import { precommit } from "./precommit.js";
import { staleDocs } from "./stale.js";
import { DEFAULT_STALE_DAYS, setRoots } from "./config.js";
import { counts, formatHuman, formatJson } from "./report.js";
import type { Finding } from "./types.js";

const VERSION = "1.0.1";

const HELP = `okf - OKF docs linter (v${VERSION})

Usage: pnpm okf <command> [flags]

Commands:
  check [--staged] [--json]   Validate frontmatter (+ links) over all docs, or only staged docs.
  links [--json]              Report dangling cross-links across the whole bundle.
  index [--dry|--check]       Regenerate per-folder index.md. --check fails on drift, writes nothing.
  stale [--days=N] [--json]   List docs older than N days (git last-commit date). Default 365.
  fix                         Auto-fix: stamp missing type, add status to archive/ docs, regenerate indexes.
  precommit                   Hook entry: regenerate+stage indexes, then check staged docs.

Global flags:
  --root=<dir>                Project root (git + repo-relative links). Default: cwd. Env: OKF_ROOT.
  --docs=<dir>                Docs tree to lint. Default: <root>/docs. Env: OKF_DOCS.

Exit codes: 0 ok | 1 errors found | 2 usage error`;

/** Print findings and return an exit code (1 iff any error). */
function emit(findings: Finding[], json: boolean, label: string): number {
  const { errors, warnings } = counts(findings);
  if (json) {
    process.stdout.write(formatJson(findings) + "\n");
  } else {
    if (findings.length) console.log(formatHuman(findings) + "\n");
    console.log(`OKF ${label}: ${errors} error(s), ${warnings} warning(s)`);
  }
  return errors > 0 ? 1 : 0;
}

function cmdCheck(staged: boolean, json: boolean): number {
  const docs = staged ? loadStagedDocs() : loadAllDocs();
  const findings = [...lintDocs(docs), ...lintLinks(docs)];
  return emit(
    findings,
    json,
    staged
      ? `check (staged, ${docs.length} docs)`
      : `check (${docs.length} docs)`,
  );
}

function cmdLinks(json: boolean): number {
  const docs = loadEveryMarkdown(); // full graph, incl. README/index
  return emit(lintLinks(docs), json, `links (${docs.length} files)`);
}

function cmdStale(days: number, json: boolean): number {
  const entries = staleDocs(days);
  if (json) {
    process.stdout.write(
      JSON.stringify({ days, count: entries.length, entries }, null, 2) + "\n",
    );
  } else {
    for (const e of entries)
      console.log(`  ${e.date}  (${e.ageDays}d)  ${e.file}`);
    console.log(`OKF stale: ${entries.length} doc(s) older than ${days} days`);
  }
  return 0; // informational
}

function cmdFix(): number {
  const r = fix();
  console.log(
    `OKF fix: stamped type on ${r.typed}, added status to ${r.statusAdded}, regenerated ${r.indexesWritten} index(es)`,
  );
  return 0;
}

function cmdPrecommit(): number {
  const findings = precommit();
  const { errors, warnings } = counts(findings);
  if (findings.length) console.log(formatHuman(findings) + "\n");
  if (errors > 0) {
    console.log(
      `OKF: ${errors} error(s) in staged docs - fix them, then re-commit.`,
    );
    return 1;
  }
  if (warnings > 0)
    console.log(`OKF: ${warnings} warning(s) in staged docs (not blocking).`);
  return 0;
}

function cmdIndex(mode: IndexMode): number {
  const res = regenerateIndexes(mode);
  const verb =
    mode === "write" ? "written" : mode === "check" ? "stale" : "would change";
  for (const s of res.skipped)
    console.error(`  SKIP ${s} - not generated, refusing to overwrite`);
  if (mode !== "write")
    for (const ch of res.changed)
      console.error(`  ${mode === "check" ? "STALE" : "would write"} ${ch}`);
  console.log(
    `OKF index${mode === "write" ? "" : ` (${mode})`}: ${res.changed.length} ${verb}${res.skipped.length ? `, ${res.skipped.length} skipped` : ""} across ${res.dirs} dirs`,
  );
  return mode === "check" && res.changed.length > 0 ? 1 : 0;
}

function main(): void {
  const argv = process.argv.slice(2);
  const cmd = argv[0];
  const flags = new Set(argv.slice(1).filter((a) => a.startsWith("--")));

  if (!cmd || flags.has("--help") || cmd === "--help" || cmd === "-h") {
    console.log(HELP);
    process.exit(cmd && cmd !== "--help" && cmd !== "-h" ? 0 : 0);
  }
  if (cmd === "--version" || cmd === "-v") {
    console.log(VERSION);
    process.exit(0);
  }

  // Resolve the project roots before any docs are loaded. Defaults: cwd and
  // cwd/docs; override with --root/--docs or OKF_ROOT/OKF_DOCS.
  const flagValue = (name: string): string | undefined => {
    const hit = argv.find((a) => a.startsWith(`${name}=`));
    return hit ? hit.slice(name.length + 1) : undefined;
  };
  setRoots({
    root: flagValue("--root") ?? process.env.OKF_ROOT,
    docs: flagValue("--docs") ?? process.env.OKF_DOCS,
  });

  let code = 0;
  switch (cmd) {
    case "check":
      code = cmdCheck(flags.has("--staged"), flags.has("--json"));
      break;
    case "links":
      code = cmdLinks(flags.has("--json"));
      break;
    case "index":
      code = cmdIndex(
        flags.has("--check") ? "check" : flags.has("--dry") ? "dry" : "write",
      );
      break;
    case "stale": {
      const daysArg = argv.find((a) => a.startsWith("--days="));
      const days = daysArg ? Number(daysArg.split("=")[1]) : DEFAULT_STALE_DAYS;
      code = cmdStale(
        Number.isFinite(days) ? days : DEFAULT_STALE_DAYS,
        flags.has("--json"),
      );
      break;
    }
    case "fix":
      code = cmdFix();
      break;
    case "precommit":
      code = cmdPrecommit();
      break;
    default:
      console.error(`okf: unknown command "${cmd}"\n`);
      console.error(HELP);
      code = 2;
  }
  process.exit(code);
}

main();
