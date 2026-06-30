import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { DOCS_ROOT } from "../src/config.js";
import { parseFrontmatter } from "../src/frontmatter.js";
import { conventionRules } from "../src/rules/conventions.js";
import { frontmatterRules } from "../src/rules/frontmatter.js";
import type { Doc, RuleId } from "../src/types.js";

function makeDoc(docsRelPath: string, content: string): Doc {
  return {
    absPath: join(DOCS_ROOT, docsRelPath),
    relPath: join("docs", docsRelPath),
    docId: docsRelPath.replace(/\.md$/, ""),
    content,
    frontmatter: parseFrontmatter(content),
  };
}
const ids = (rs: { ruleId: RuleId }[]) => rs.map((r) => r.ruleId);

describe("frontmatterRules", () => {
  it("passes a clean doc", () => {
    expect(
      frontmatterRules(
        makeDoc(
          "sky/x.md",
          "---\ntype: guide\ndescription: A clear one-liner\n---\n# X\n",
        ),
      ),
    ).toEqual([]);
  });

  it("flags a missing block, then stops", () => {
    expect(
      ids(frontmatterRules(makeDoc("sky/x.md", "# no frontmatter\n"))),
    ).toEqual(["frontmatter-missing"]);
  });

  it("flags missing type and description", () => {
    const r = ids(
      frontmatterRules(makeDoc("sky/x.md", "---\ntags: [a]\n---\n")),
    );
    expect(r).toContain("type-missing");
    expect(r).toContain("description-missing");
  });

  it("flags duplicate keys", () => {
    expect(
      ids(
        frontmatterRules(
          makeDoc(
            "sky/x.md",
            "---\ntype: guide\ntype: adr\ndescription: x\n---\n",
          ),
        ),
      ),
    ).toContain("duplicate-frontmatter-key");
  });

  it("flags a YAML-unsafe (unquoted colon) value", () => {
    expect(
      ids(
        frontmatterRules(
          makeDoc(
            "sky/x.md",
            "---\ntype: guide\ndescription: Storage: how it works\n---\n",
          ),
        ),
      ),
    ).toContain("value-yaml-unsafe");
  });

  it("flags a block-scalar description as multiline", () => {
    expect(
      ids(
        frontmatterRules(
          makeDoc(
            "sky/x.md",
            "---\ntype: guide\ndescription: |\n  multi\n  line\n---\n",
          ),
        ),
      ),
    ).toContain("description-multiline");
  });

  it("does NOT require a description for archived docs (frozen, exempt)", () => {
    const r = ids(
      frontmatterRules(
        makeDoc("archive/old.md", "---\ntype: guide\n---\n# Old\n"),
      ),
    );
    expect(r).not.toContain("description-missing");
    expect(r).not.toContain("type-missing"); // type still required
  });

  it("flags an over-long description", () => {
    const long = "x".repeat(300);
    expect(
      ids(
        frontmatterRules(
          makeDoc("sky/x.md", `---\ntype: guide\ndescription: ${long}\n---\n`),
        ),
      ),
    ).toContain("description-too-long");
  });
});

describe("conventionRules", () => {
  it("flags an unknown type", () => {
    expect(
      ids(
        conventionRules(
          makeDoc("sky/x.md", "---\ntype: Playbook\ndescription: x\n---\n"),
        ),
      ),
    ).toContain("type-unknown");
  });

  it("flags a filename/type mismatch for a misfiled doc", () => {
    // A guide-typed doc inside decisions/ should be adr.
    expect(
      ids(
        conventionRules(
          makeDoc(
            "decisions/0001-x.md",
            "---\ntype: guide\ndescription: x\n---\n",
          ),
        ),
      ),
    ).toContain("filename-type-mismatch");
  });

  it("flags invalid status", () => {
    expect(
      ids(
        conventionRules(
          makeDoc(
            "sky/x.md",
            "---\ntype: guide\ndescription: x\nstatus: wip\n---\n",
          ),
        ),
      ),
    ).toContain("status-invalid");
  });

  it("flags an archive/ doc missing status", () => {
    expect(
      ids(
        conventionRules(
          makeDoc("archive/old.md", "---\ntype: guide\ndescription: x\n---\n"),
        ),
      ),
    ).toContain("archive-status-missing");
  });

  it("accepts an archive/ doc marked superseded", () => {
    expect(
      ids(
        conventionRules(
          makeDoc(
            "archive/old.md",
            "---\ntype: guide\ndescription: x\nstatus: superseded\n---\n",
          ),
        ),
      ),
    ).not.toContain("archive-status-missing");
  });

  it("flags multiple H1s", () => {
    expect(
      ids(
        conventionRules(
          makeDoc(
            "sky/x.md",
            "---\ntype: guide\ndescription: x\n---\n# One\n## sub\n# Two\n",
          ),
        ),
      ),
    ).toContain("multiple-h1");
  });
});
