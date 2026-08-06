import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { buildDiagrams, targetPathFor } from "../src/diagram/build.js";
import { parseDiagramMd } from "../src/diagram/dsl.js";
import { generatedMarker, renderDiagramHtml } from "../src/diagram/template.js";
import type { DiagramModel } from "../src/diagram/types.js";
import { validateDiagram } from "../src/diagram/validate.js";
import { parseFrontmatter } from "../src/frontmatter.js";

const FIXTURE = join(__dirname, "fixtures", "example.diagram.json");
const FIXTURE_MD = join(__dirname, "fixtures", "example.diagram.md");
const model = (): DiagramModel => JSON.parse(readFileSync(FIXTURE, "utf8"));

describe("validateDiagram", () => {
  it("accepts the example fixture", () => {
    expect(validateDiagram(model())).toEqual([]);
  });

  it("rejects edges to unknown ids", () => {
    const m = model();
    m.edges.push({ from: "user", to: "ghost" });
    const issues = validateDiagram(m);
    expect(issues.some((i) => i.message.includes('"ghost" does not exist'))).toBe(true);
  });

  it("rejects duplicate ids across boxes and table fields", () => {
    const m = model();
    // "f_acc_uid" already exists as a field id in section 2
    (m.sections[0].body as { children: unknown[] }).children.push({
      kind: "box",
      id: "f_acc_uid",
      name: "Impostor",
    });
    const issues = validateDiagram(m);
    expect(issues.some((i) => i.message.includes('duplicate id "f_acc_uid"'))).toBe(true);
  });

  it("rejects unknown kinds, layouts, roles, and sides", () => {
    const m = model();
    (m.sections[0].body as { children: unknown[] }).children.push({ kind: "blob" });
    m.edges.push({ from: "user", to: "api", role: "magenta" as never, ex: "x" as never });
    const msgs = validateDiagram(m).map((i) => i.message);
    expect(msgs.some((s) => s.includes('unknown node kind "blob"'))).toBe(true);
    expect(msgs.some((s) => s.includes('unknown edge role "magenta"'))).toBe(true);
    expect(msgs.some((s) => s.includes('unknown exit side "x"'))).toBe(true);
  });
});

describe("renderDiagramHtml", () => {
  it("emits a self-contained page with the marker, model, and runtime", () => {
    const html = renderDiagramHtml(model(), "example.diagram.json");
    expect(html.startsWith(generatedMarker("example.diagram.json"))).toBe(true);
    expect(html).toContain("<title>OKF Diagrams - example</title>");
    expect(html).toContain("var MODEL=");
    expect(html).toContain("routeAstar"); // the router shipped
    expect(html).toContain('data-theme="light"'); // both themes present
    expect(html).not.toContain("</script></script>"); // sanity
  });

  it("puts the model BEFORE the library code, with a skip banner", () => {
    const html = renderDiagramHtml(model(), "example.diagram.json");
    const modelAt = html.indexOf("var MODEL=");
    const bannerAt = html.indexOf("LIBRARY CODE BELOW");
    const cssAt = html.indexOf("<style>");
    const runtimeAt = html.indexOf("routeAstar");
    expect(modelAt).toBeGreaterThan(-1);
    expect(modelAt).toBeLessThan(bannerAt);
    expect(bannerAt).toBeLessThan(cssAt);
    expect(cssAt).toBeLessThan(runtimeAt);
  });

  it("minifies the runtime to valid JS (no ASI breakage) and one-lines the CSS", () => {
    const html = renderDiagramHtml(model(), "example.diagram.json");
    const css = /<style>([\s\S]*?)<\/style>/.exec(html)![1];
    expect(css.includes("\n")).toBe(false);
    const js = html.slice(html.lastIndexOf("<script>") + 8, html.lastIndexOf("</script>"));
    expect(js.split("\n").some((l) => l.startsWith(" "))).toBe(false);
    // parses => the line-joining minifier cannot have changed meaning
    expect(() => new Function(js)).not.toThrow();
  });

  it("escapes < in the injected model so </script> cannot break out", () => {
    const m = model();
    m.caption = "a </script> attack <b>";
    const html = renderDiagramHtml(m, "example.diagram.json");
    expect(html).not.toContain("a </script>");
    expect(html).toContain("a \\u003c/script>");
  });
});

describe("buildDiagrams", () => {
  let dir: string;
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("writes targets, then reports clean; --check flags drift; errors surface", () => {
    dir = mkdtempSync(join(tmpdir(), "okfd-"));
    const src = join(dir, "example.diagram.json");
    writeFileSync(src, readFileSync(FIXTURE));

    const first = buildDiagrams("write", dir);
    expect(first.errors).toEqual([]);
    expect(first.built).toHaveLength(1);
    expect(readFileSync(targetPathFor(src), "utf8")).toContain("var MODEL=");

    // clean rebuild: nothing to do
    expect(buildDiagrams("check", dir).stale).toEqual([]);

    // drift: someone edited the generated file
    writeFileSync(targetPathFor(src), "tampered");
    const check = buildDiagrams("check", dir);
    expect(check.stale).toHaveLength(1);

    // invalid source: error, no write
    writeFileSync(src, "{not json");
    const bad = buildDiagrams("write", dir);
    expect(bad.errors.some((e) => e.message.includes("invalid JSON"))).toBe(true);
  });

  it("rejects a .md and .json source pair that render to the same target", () => {
    dir = mkdtempSync(join(tmpdir(), "okfd-"));
    writeFileSync(join(dir, "example.diagram.json"), readFileSync(FIXTURE));
    writeFileSync(join(dir, "example.diagram.md"), readFileSync(FIXTURE_MD));
    const res = buildDiagrams("write", dir);
    expect(res.errors.some((e) => e.message.includes("same target"))).toBe(true);
    expect(res.built).toHaveLength(1); // only one of the pair rendered
  });

  it("builds doc-mode sources and rejects unknown render values", () => {
    dir = mkdtempSync(join(tmpdir(), "okfd-"));
    const docFixture = join(__dirname, "fixtures", "storage-notes.diagram.md");
    writeFileSync(join(dir, "storage-notes.diagram.md"), readFileSync(docFixture));
    const ok = buildDiagrams("write", dir);
    expect(ok.errors).toEqual([]);
    expect(readFileSync(join(dir, "storage-notes.diagram.html"), "utf8")).toContain(
      "var DOC_MODE=true;",
    );
    writeFileSync(
      join(dir, "storage-notes.diagram.md"),
      readFileSync(docFixture, "utf8").replace("render: doc", "render: slides"),
    );
    const bad = buildDiagrams("write", dir);
    expect(bad.errors.some((e) => e.message.includes('render: "slides"'))).toBe(true);
  });
});

describe("okf-d DSL", () => {
  const parseFixture = () => {
    const raw = readFileSync(FIXTURE_MD, "utf8");
    const fm = parseFrontmatter(raw);
    return parseDiagramMd(fm.body, fm.rawLines.length + 2);
  };

  it("parses the DSL fixture into EXACTLY the JSON fixture's model", () => {
    const r = parseFixture();
    expect(r.errors).toEqual([]);
    expect(r.model).toEqual(model());
    expect(validateDiagram(r.model!)).toEqual([]);
  });

  it("both source formats share the localStorage doc name", () => {
    const fromJson = renderDiagramHtml(model(), "example.diagram.json");
    const fromMd = renderDiagramHtml(parseFixture().model!, "example.diagram.md");
    expect(fromJson).toContain('var DOC_NAME="example";');
    expect(fromMd).toContain('var DOC_NAME="example";');
  });

  it("reports bad edge lines with line numbers", () => {
    const r = parseDiagramMd(
      "# T\n\n```okf-d\nsection: S\nrow:\n  a: A\n  b: B\n\nedges:\n  a --> b\n```\n",
      0,
    );
    expect(r.errors.some((e) => e.includes("line 10") && e.includes("bad edge"))).toBe(true);
  });

  it("rejects prose after the first block (doc mode is later)", () => {
    const r = parseDiagramMd("# T\n\n```okf-d\nsection: S\nrow:\n  a: A\n```\n\nstray prose\n", 0);
    expect(r.errors.some((e) => e.includes("prose after the first okf-d block"))).toBe(true);
  });

  it("requires a section line and unique section ids", () => {
    const missing = parseDiagramMd("# T\n\n```okf-d\nrow:\n  a: A\n```\n", 0);
    expect(missing.errors.some((e) => e.includes("missing its `section:"))).toBe(true);
    const dupe = parseDiagramMd(
      "# T\n\n```okf-d\nsection: S\nrow:\n  a: A\n```\n\n```okf-d\nsection: S\nrow:\n  b: B\n```\n",
      0,
    );
    expect(dupe.errors.some((e) => e.includes("duplicate section"))).toBe(true);
  });

  it("parses bidirectional arrows, self-loops, and nudge", () => {
    const r = parseDiagramMd(
      "# T\n\n```okf-d\nsection: S\nrow:\n  a[nudge=24,-18]: A\n  b: B\n\nedges:\n  a <-teal-> b : RPC\n  a -> a @b\n```\n",
      0,
    );
    expect(r.errors).toEqual([]);
    const m = r.model!;
    expect(m.edges[0]).toEqual({ from: "a", to: "b", dir: "both", role: "teal", label: "RPC" });
    expect(m.edges[1]).toEqual({ from: "a", to: "a", ex: "b" });
    const box = (m.sections[0].body as { children: { nudge?: number[] }[] }).children[0];
    expect(box.nudge).toEqual([24, -18]);
    expect(validateDiagram(m)).toEqual([]);
  });

  it("rejects unknown roles and flags in brackets", () => {
    const r = parseDiagramMd("# T\n\n```okf-d\nsection: S\nrow:\n  a[magenta]: A\n```\n", 0);
    expect(r.errors.some((e) => e.includes('unknown role/flag "magenta"'))).toBe(true);
  });
});

describe("doc mode", () => {
  const FIXTURE_DOC = join(__dirname, "fixtures", "storage-notes.diagram.md");
  const parseDoc = () => {
    const fm = parseFrontmatter(readFileSync(FIXTURE_DOC, "utf8"));
    return parseDiagramMd(fm.body, fm.rawLines.length + 2, { render: "doc" });
  };

  it("splits lead content into a page intro, per-section prose, and an outro", () => {
    const r = parseDoc();
    expect(r.errors).toEqual([]);
    const m = r.model!;
    expect(m.render).toBe("doc");

    // content before the FIRST section belongs to the page, not to section 1
    expect(m.intro![0]).toEqual({
      kind: "p",
      text: "This intro paragraph belongs to the first section. It mentions `sky-stored` and **one daemon per host**.",
    });
    const table = m.intro!.find((b) => b.kind === "dtable") as {
      header: string[];
      rows: string[][];
    };
    expect(table.header).toEqual(["Tier", "Latency", "Owner"]);
    expect(table.rows).toHaveLength(3);
    expect(m.sections[0].prose).toBeUndefined();

    // content between two fences attaches to the section that follows it
    expect(m.sections[1].prose!.some((b) => b.kind === "ul" && b.items.length === 2)).toBe(true);

    // trailing content becomes the outro, with the full markdown vocabulary
    const kinds = m.outro!.map((b) => b.kind);
    expect(kinds).toContain("quote");
    expect(kinds).toContain("hr");
    const ol = m.outro!.find((b) => b.kind === "ul") as {
      ordered?: boolean;
      items: { text: string; sub?: { text: string }[] }[];
    };
    expect(ol.ordered).toBe(true);
    expect(ol.items).toHaveLength(3);
    expect(ol.items[1].sub).toHaveLength(2);
  });

  it("renders a doc-mode page (DOC_MODE flag, doc body class, prose/table markup)", () => {
    const html = renderDiagramHtml(parseDoc().model!, "storage-notes.diagram.md");
    expect(html).toContain("var DOC_MODE=true;");
    expect(html).toContain("body.doc");
    expect(html).toContain("dtable");
    expect(validateDiagram(parseDoc().model!)).toEqual([]);
  });

  it("canvas mode still rejects prose after the first fence", () => {
    const r = parseDiagramMd("# T\n\n```okf-d\nsection: S\nrow:\n  a: A\n```\n\nstray\n", 0, {
      render: "canvas",
    });
    expect(r.errors.some((e) => e.includes("needs doc mode"))).toBe(true);
  });
});
