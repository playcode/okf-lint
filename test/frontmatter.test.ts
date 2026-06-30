import { describe, expect, it } from "vitest";

import {
  deriveTitle,
  insertKeyIfAbsent,
  parseFrontmatter,
  serializeScalar,
  upsertType,
} from "../src/frontmatter.js";

describe("parseFrontmatter", () => {
  it("parses type + description", () => {
    const fm = parseFrontmatter(
      "---\ntype: guide\ndescription: Hello world\n---\n\n# Title\n",
    );
    expect(fm.hadFrontmatter).toBe(true);
    expect(fm.data.type).toBe("guide");
    expect(fm.data.description).toBe("Hello world");
    expect(fm.body.trim()).toBe("# Title");
  });

  it("strips a BOM and normalizes CRLF", () => {
    const fm = parseFrontmatter(
      "﻿---\r\ntype: adr\r\ndescription: x\r\n---\r\n\r\nbody",
    );
    expect(fm.hadFrontmatter).toBe(true);
    expect(fm.data.type).toBe("adr");
    expect(fm.data.description).toBe("x");
  });

  it("treats a leading thematic break with no keys as NOT frontmatter", () => {
    const fm = parseFrontmatter("---\nintro paragraph\nmore prose\n---\nrest");
    expect(fm.hadFrontmatter).toBe(false);
  });

  it("treats an unterminated block as NOT frontmatter", () => {
    const fm = parseFrontmatter("---\ntype: guide\nno closing delimiter\n");
    expect(fm.hadFrontmatter).toBe(false);
  });

  it("detects duplicate keys (silent last-wins corruption signal)", () => {
    const fm = parseFrontmatter(
      "---\ntype: guide\ntype: adr\ndescription: x\n---\n",
    );
    expect(fm.duplicateKeys).toContain("type");
    expect(fm.data.type).toBe("adr"); // last wins
  });

  it("records 1-based key line numbers", () => {
    const fm = parseFrontmatter("---\ntype: guide\ndescription: x\n---\n");
    expect(fm.keyLines.type).toBe(2);
    expect(fm.keyLines.description).toBe(3);
  });

  it("parses flow-list tags and unquotes scalars", () => {
    const fm = parseFrontmatter(
      '---\ntype: guide\ndescription: "x"\ntags: [sky, storage]\n---\n',
    );
    expect(fm.data.description).toBe("x");
    expect(fm.data.tags).toEqual(["sky", "storage"]);
  });
});

describe("upsertType", () => {
  it("prepends a fresh block when there is no frontmatter", () => {
    const out = upsertType("# Title\n", parseFrontmatter("# Title\n"), "guide");
    const fm = parseFrontmatter(out);
    expect(fm.data.type).toBe("guide");
    expect(fm.body.trim()).toBe("# Title");
  });

  it("injects into an existing block without duplicating", () => {
    const src = "---\ndescription: x\n---\n\nbody";
    const out = upsertType(src, parseFrontmatter(src), "adr");
    const fm = parseFrontmatter(out);
    expect(fm.data.type).toBe("adr");
    expect(fm.data.description).toBe("x");
    expect(fm.duplicateKeys).toEqual([]);
  });

  it("does not corrupt a doc whose body opens with a thematic break", () => {
    // The leading `---\n...\n---` is a thematic break (no keys), not frontmatter,
    // so upsertType prepends a clean block and leaves the body (incl. its `---`) intact.
    const src = "---\n# not frontmatter\n---\nbody";
    const out = upsertType(src, parseFrontmatter(src), "guide");
    const parsed = parseFrontmatter(out);
    expect(parsed.data.type).toBe("guide");
    expect(parsed.duplicateKeys).toEqual([]); // no second `type` trapped from the body
    expect(parsed.body).toContain("# not frontmatter");
  });
});

describe("insertKeyIfAbsent", () => {
  it("adds a key when absent", () => {
    const src = "---\ntype: guide\ndescription: x\n---\n";
    const out = insertKeyIfAbsent(
      src,
      parseFrontmatter(src),
      "status",
      "archived",
    );
    expect(parseFrontmatter(out!).data.status).toBe("archived");
  });

  it("returns null when the key is already present", () => {
    const src = "---\ntype: guide\nstatus: active\n---\n";
    expect(
      insertKeyIfAbsent(src, parseFrontmatter(src), "status", "archived"),
    ).toBeNull();
  });
});

describe("deriveTitle", () => {
  it("prefers explicit title, then H1, then filename", () => {
    expect(
      deriveTitle(
        parseFrontmatter("---\ntype: guide\ntitle: Explicit\n---\n# H1\n"),
        "/a/b.md",
      ),
    ).toBe("Explicit");
    expect(
      deriveTitle(
        parseFrontmatter("---\ntype: guide\n---\n# From H1\n"),
        "/a/b.md",
      ),
    ).toBe("From H1");
    expect(
      deriveTitle(
        parseFrontmatter("---\ntype: guide\n---\nno heading\n"),
        "/a/my-file.md",
      ),
    ).toBe("my-file");
  });
});

describe("serializeScalar", () => {
  it("quotes values that would break a bare scalar", () => {
    expect(serializeScalar("plain words")).toBe("plain words");
    expect(serializeScalar("has: colon")).toBe('"has: colon"');
    expect(serializeScalar("")).toBe('""');
  });
});
