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
export { buildDiagrams, walkDiagramSources, targetPathFor } from "./diagram/build.js";
export type { DiagramMode, DiagramResult, DiagramError } from "./diagram/build.js";
export { parseDiagramMd } from "./diagram/dsl.js";
export { exportImages } from "./diagram/images.js";
export type { ImageTheme, ImagesResult } from "./diagram/images.js";
export { renderDiagramHtml, generatedMarker, RUNTIME_VERSION } from "./diagram/template.js";
export { validateDiagram } from "./diagram/validate.js";
export type {
  DiagramModel,
  DiagramNode,
  DiagramEdge,
  DiagramSection,
  DiagramRole,
  DiagramLayout,
} from "./diagram/types.js";
