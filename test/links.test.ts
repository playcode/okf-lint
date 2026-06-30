import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { DOCS_ROOT, REPO_ROOT, setRoots } from "../src/config.js";
import { extractLinks, stripCode } from "../src/markdown.js";
import { resolveTarget } from "../src/links.js";

// Hermetic fixture repo so link resolution is tested against a known on-disk
// tree, not this package's host repo. Pin roots here (overrides test/setup.ts
// for this file; vitest isolates modules per file).
const FIXTURE_ROOT = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "repo");
setRoots({ root: FIXTURE_ROOT });

describe("stripCode", () => {
  it("blanks fenced code but preserves line count and length", () => {
    const src = 'before\n```js\norder: [["createdAt", "ASC"]]\n```\nafter';
    const out = stripCode(src);
    expect(out.split("\n").length).toBe(src.split("\n").length);
    expect(out).toContain("before");
    expect(out).toContain("after");
    expect(out).not.toContain("createdAt"); // fence content gone
  });

  it("blanks inline code spans", () => {
    const out = stripCode("text `[[wikilink]]` more");
    expect(out).not.toContain("[[wikilink]]");
    expect(out).toContain("text");
    expect(out).toContain("more");
  });

  it("handles ~~~ fences and multi-backtick inline", () => {
    expect(stripCode("~~~\n[[x]]\n~~~")).not.toContain("[[x]]");
    expect(stripCode("a ``[[y]]`` b")).not.toContain("[[y]]");
  });
});

describe("extractLinks", () => {
  it("ignores links inside code (the Sequelize / wikilink-example false positives)", () => {
    const src = [
      "Real [link](./a.md).",
      "```",
      "order: [['order', 'ASC']]",
      "```",
      "Syntax: `[[people/ruslan]]`",
    ].join("\n");
    const targets = extractLinks(src).map((l) => l.target);
    expect(targets).toContain("./a.md");
    expect(targets).not.toContain("'order', 'ASC'");
    expect(targets).not.toContain("people/ruslan");
  });

  it("extracts inline, image, wikilink, ref-def, and <> destinations", () => {
    const src = [
      "[a](./a.md)",
      "![img](./pic.png)",
      "see [[sky/11-storage]]",
      "[label]: ./ref.md",
      "[spaced](<./a b.md>)",
    ].join("\n");
    const targets = extractLinks(src).map((l) => l.target);
    expect(targets).toEqual(
      expect.arrayContaining([
        "./a.md",
        "./pic.png",
        "sky/11-storage",
        "./ref.md",
        "./a b.md",
      ]),
    );
  });

  it("records line numbers", () => {
    const links = extractLinks("line1\n[x](./y.md)\n");
    expect(links[0].line).toBe(2);
  });
});

describe("resolveTarget", () => {
  const from = join(DOCS_ROOT, "architecture", "01-overview.md");

  it("skips URL schemes, mailto, and bare same-page anchors", () => {
    expect(resolveTarget("https://x.com", "inline", from).skip).toBe(true);
    expect(resolveTarget("mailto:a@b.com", "inline", from).skip).toBe(true);
    expect(resolveTarget("#section", "inline", from).skip).toBe(true);
  });

  it("strips #fragment and #Lnnn before checking existence", () => {
    // CLAUDE.md exists at repo root; an absolute link with a line anchor resolves to it.
    const r = resolveTarget("/CLAUDE.md#L10", "inline", from);
    expect(r.skip).toBe(false);
    expect(r.exists).toBe(true);
  });

  it("resolves absolute links against repo root", () => {
    expect(resolveTarget("/CLAUDE.md", "inline", from).exists).toBe(true);
    expect(resolveTarget("/does-not-exist-xyz.md", "inline", from).exists).toBe(
      false,
    );
  });

  it("resolves relative links against the linking file", () => {
    // docs/architecture/01-overview.md -> ../README.md == docs/README.md (exists)
    expect(resolveTarget("../README.md", "inline", from).exists).toBe(true);
  });

  it("resolves wikilinks against docs root, adding .md, stripping alias/anchor", () => {
    expect(
      resolveTarget("README", "wikilink", join(DOCS_ROOT, "x.md")).resolvedAbs,
    ).toBe(join(DOCS_ROOT, "README.md"));
    expect(resolveTarget("sky/does-not-exist", "wikilink", from).exists).toBe(
      false,
    );
    expect(resolveTarget("README|alias", "wikilink", from).resolvedAbs).toBe(
      join(DOCS_ROOT, "README.md"),
    );
  });

  it("resolves directory targets", () => {
    expect(resolveTarget("../sky/", "inline", from).exists).toBe(true); // docs/sky exists
  });

  it("verifies out-of-docs (code) targets on the filesystem", () => {
    expect(resolveTarget("/package.json", "inline", from).exists).toBe(true);
    expect(resolveTarget("/no/such/file.ts", "inline", from).exists).toBe(
      false,
    );
  });

  it("does not falsely resolve relative to REPO_ROOT", () => {
    // guard: REPO_ROOT is the fixture repo root these tests pinned via setRoots.
    expect(REPO_ROOT).toBe(FIXTURE_ROOT);
  });
});
