/** Shared types for the OKF linter. */

export type Severity = "error" | "warning";

/**
 * Stable rule identifiers. Adding a rule means adding its id here and a severity
 * in config.ts SEVERITY so behavior is declared in one place.
 */
export type RuleId =
  | "frontmatter-missing"
  | "type-missing"
  | "description-missing"
  | "value-yaml-unsafe"
  | "duplicate-frontmatter-key"
  | "description-multiline"
  | "description-too-long"
  | "type-unknown"
  | "status-invalid"
  | "filename-type-mismatch"
  | "archive-status-missing"
  | "adr-superseded-unmarked"
  | "multiple-h1"
  | "link-dangling"
  | "index-not-generated"
  | "index-stale"
  | "diagram-invalid";

export interface Finding {
  ruleId: RuleId;
  severity: Severity;
  /** Repo-relative path, e.g. "docs/sky/01-overview.md". */
  file: string;
  /** 1-based line number when known. */
  line?: number;
  message: string;
}

/** A parsed knowledge document. */
export interface Doc {
  /** Absolute filesystem path. */
  absPath: string;
  /** Repo-relative path (for reporting), e.g. "docs/sky/01-overview.md". */
  relPath: string;
  /** docs/-relative id without the .md suffix, e.g. "sky/01-overview". */
  docId: string;
  /** Raw file content (LF-normalized). For --staged mode this is the staged blob. */
  content: string;
  frontmatter: Frontmatter;
}

export interface Frontmatter {
  /** Parsed key -> scalar value (or flow-list array). Last value wins on duplicates. */
  data: Record<string, string | string[]>;
  /** Keys that appeared more than once in the block (silent-corruption signal). */
  duplicateKeys: string[];
  /** Body after the closing delimiter. */
  body: string;
  /** Whether a valid frontmatter block (delimited, with >=1 key) was present. */
  hadFrontmatter: boolean;
  /** 1-based line of each parsed key, for precise diagnostics. */
  keyLines: Record<string, number>;
  /** Raw lines between the delimiters (for value-safety/multiline inspection). */
  rawLines: string[];
}

/** Context shared by all rules during a lint run. */
export interface LintContext {
  repoRoot: string;
  docsRoot: string;
  /** Docs to lint (all, or only staged). */
  docs: Doc[];
  /** Absolute paths of every .md in docs/ (incl. reserved) for link resolution. */
  docMarkdownPaths: Set<string>;
  /** Whether this run is restricted to staged files. */
  stagedOnly: boolean;
}
