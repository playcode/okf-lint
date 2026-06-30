/**
 * @playcode/okf-lint - programmatic API.
 *
 * Point the linter at a project with `setRoots({ root, docs })`, load docs, then
 * run the checks. The CLI (`okf`) is a thin wrapper over these.
 *
 * @example
 * import { setRoots, loadAllDocs, lintDocs, lintLinks } from "@playcode/okf-lint";
 * setRoots({ root: process.cwd() });
 * const docs = loadAllDocs();
 * const findings = [...lintDocs(docs), ...lintLinks(docs)];
 */
export { setRoots, REPO_ROOT, DOCS_ROOT, inferType, TYPE_TAXONOMY, STATUS_ENUM } from "./config.js";
export { loadAllDocs, loadStagedDocs, loadEveryMarkdown } from "./doc.js";
export { lintDocs } from "./lint.js";
export { lintLinks } from "./links.js";
export { regenerateIndexes, type IndexMode, type IndexResult } from "./index-gen.js";
export { staleDocs } from "./stale.js";
export { fix } from "./fix.js";
export { precommit } from "./precommit.js";
export { counts, formatHuman, formatJson } from "./report.js";
export { parseFrontmatter } from "./frontmatter.js";
export type { Doc, Finding, Frontmatter, RuleId, Severity } from "./types.js";
