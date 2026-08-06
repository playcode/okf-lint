#!/usr/bin/env node
/** okf - linter for the OKF-style docs/ knowledge base. */

import { buildDiagrams, convertJsonToDsl, type DiagramMode } from "./diagram/build.js";
import { exportImages, type ImageTheme } from "./diagram/images.js";
import { fmtDiagrams } from "./diagram/fmt.js";
import { verifyDiagrams } from "./diagram/verify.js";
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

const VERSION = "1.6.0";

const HELP = `okf - OKF docs linter (v${VERSION})

Usage: pnpm okf <command> [flags]

Commands:
  check [--staged] [--json]   Validate frontmatter (+ links) over all docs, or only staged docs.
  links [--json]              Report dangling cross-links across the whole bundle.
  index [--dry|--check]       Regenerate per-folder index.md. --check fails on drift, writes nothing.
  diagram [--dry|--check]     Render *.diagram.md / *.diagram.json sources to sibling .html canvases.
          [--images[=T]]      PNG previews, T: dark|light|both (default dark). ON by default; needs playwright.
          [--no-images]       HTML only - skip the PNG previews.
          [--no-embed]        Do not write the preview block (image + canvas link) into the sources.
          [--verify]          Prove the router invariants per diagram in headless Chromium (needs playwright).
          [--fmt]             Align box-line columns in *.diagram.md sources (whitespace only).
          [--to-dsl]          Convert *.diagram.json sources to the compact *.diagram.md DSL (round-trip guarded).
  stale [--days=N] [--json]   List docs older than N days (git last-commit date). Default 365.
  fix                         Auto-fix: stamp missing type, add status to archive/ docs, regenerate indexes.
  precommit                   Hook entry: regenerate+stage indexes + diagrams, then check staged docs.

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
  const diagramFindings: Finding[] = buildDiagrams("dry").errors.map((e) => ({
    ruleId: "diagram-invalid",
    severity: "error",
    file: e.file,
    message: e.message,
  }));
  const findings = [...lintDocs(docs), ...lintLinks(docs), ...diagramFindings];
  return emit(
    findings,
    json,
    staged ? `check (staged, ${docs.length} docs)` : `check (${docs.length} docs)`,
  );
}

function cmdLinks(json: boolean): number {
  const docs = loadEveryMarkdown(); // full graph, incl. README/index
  return emit(lintLinks(docs), json, `links (${docs.length} files)`);
}

function cmdStale(days: number, json: boolean): number {
  const entries = staleDocs(days);
  if (json) {
    process.stdout.write(JSON.stringify({ days, count: entries.length, entries }, null, 2) + "\n");
  } else {
    for (const e of entries) console.log(`  ${e.date}  (${e.ageDays}d)  ${e.file}`);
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
    console.log(`OKF: ${errors} error(s) in staged docs - fix them, then re-commit.`);
    return 1;
  }
  if (warnings > 0) console.log(`OKF: ${warnings} warning(s) in staged docs (not blocking).`);
  return 0;
}

function cmdDiagram(mode: DiagramMode): number {
  const res = buildDiagrams(mode);
  for (const e of res.errors) console.error(`  ERROR ${e.file}: ${e.message}`);
  if (mode !== "write")
    for (const s of res.stale)
      console.error(`  ${mode === "check" ? "STALE" : "would write"} ${s}`);
  const verb = mode === "write" ? "rendered" : mode === "check" ? "stale" : "would render";
  const n = mode === "write" ? res.built.length : res.stale.length;
  console.log(
    `OKF diagram${mode === "write" ? "" : ` (${mode})`}: ${n} ${verb} of ${res.sources} source(s)${res.errors.length ? `, ${res.errors.length} error(s)` : ""}`,
  );
  if (res.errors.length) return 1;
  return mode === "check" && res.stale.length > 0 ? 1 : 0;
}

function cmdIndex(mode: IndexMode): number {
  const res = regenerateIndexes(mode);
  const verb = mode === "write" ? "written" : mode === "check" ? "stale" : "would change";
  for (const s of res.skipped) console.error(`  SKIP ${s} - not generated, refusing to overwrite`);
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
      code = cmdIndex(flags.has("--check") ? "check" : flags.has("--dry") ? "dry" : "write");
      break;
    case "diagram": {
      const mode: DiagramMode = flags.has("--check")
        ? "check"
        : flags.has("--dry")
          ? "dry"
          : "write";
      if (flags.has("--to-dsl")) {
        const res = convertJsonToDsl();
        for (const e of res.errors) console.error(`  ERROR ${e.file}: ${e.message}`);
        for (const c of res.converted) console.log(`  converted -> ${c}`);
        console.log(
          `OKF diagram to-dsl: ${res.converted.length} converted${res.errors.length ? `, ${res.errors.length} error(s)` : ""}`,
        );
        if (res.errors.length) process.exit(1);
        code = cmdDiagram("write");
        break;
      }
      if (flags.has("--fmt")) {
        const changed = fmtDiagrams();
        for (const c of changed) console.log(`  fmt ${c}`);
        console.log(`OKF diagram fmt: ${changed.length} file(s) changed`);
        code = cmdDiagram(mode);
        break;
      }
      if (flags.has("--verify")) {
        const pre = cmdDiagram(mode === "dry" ? "dry" : "write");
        if (pre !== 0) process.exit(pre);
        void verifyDiagrams().then((res) => {
          for (const e of res.errors) console.error(`  FAIL ${e.file}: ${e.message}`);
          console.log(
            `OKF diagram verify: ${res.passed.length} passed${res.errors.length ? `, ${res.errors.length} violation(s)` : ""}`,
          );
          process.exit(res.errors.length ? 1 : 0);
        });
        return;
      }
      const imagesFlag = argv.find((a) => a === "--images" || a.startsWith("--images="));
      // Previews are the point of the markdown workflow, so a plain
      // `okf diagram` refreshes them too. --no-images keeps it HTML-only
      // (precommit and `okf check` never take this path).
      const wantImages = !flags.has("--no-images") && mode === "write";
      if (imagesFlag || wantImages) {
        const themeArg = imagesFlag && imagesFlag.includes("=") ? imagesFlag.split("=")[1] : "dark";
        const themes: ImageTheme[] | null =
          themeArg === "both"
            ? ["dark", "light"]
            : themeArg === "dark" || themeArg === "light"
              ? [themeArg]
              : null;
        if (!themes) {
          console.error(`okf: bad --images value "${themeArg}" (dark|light|both)`);
          process.exit(2);
        }
        const pre = cmdDiagram("write");
        if (pre !== 0) process.exit(pre);
        void exportImages(themes, undefined, !flags.has("--no-embed")).then((res) => {
          const missingPeer = res.errors.some((e) => e.file === "(setup)");
          if (missingPeer && !imagesFlag) {
            console.log('OKF diagram images: skipped (optional peer "playwright" not installed)');
            process.exit(0);
          }
          for (const e of res.errors) console.error(`  ERROR ${e.file}: ${e.message}`);
          for (const w of res.written) console.log(`  wrote ${w}`);
          for (const e of res.embedded) console.log(`  preview + canvas link embedded in ${e}`);
          // a first-time embed edits the source after it was rendered; rebuild
          // so `--check` (and precommit) can never see drift from our own write
          if (res.embedded.length) buildDiagrams("write");
          console.log(
            `OKF diagram images: ${res.written.length} written${res.embedded.length ? `, ${res.embedded.length} source(s) preview inline` : ""}${res.errors.length ? `, ${res.errors.length} error(s)` : ""}`,
          );
          process.exit(res.errors.length ? 1 : 0);
        });
        return;
      }
      code = cmdDiagram(mode);
      break;
    }
    case "stale": {
      const daysArg = argv.find((a) => a.startsWith("--days="));
      const days = daysArg ? Number(daysArg.split("=")[1]) : DEFAULT_STALE_DAYS;
      code = cmdStale(Number.isFinite(days) ? days : DEFAULT_STALE_DAYS, flags.has("--json"));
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
