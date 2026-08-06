/**
 * PNG export for diagram canvases - `okf diagram --images[=dark|light|both]`.
 *
 * Renders each generated `.html` canvas in headless Chromium and captures the
 * full diagram element per theme as `<base>.<theme>.png` next to the source -
 * ready to embed in READMEs, markdown docs, or a <picture> tag with a
 * prefers-color-scheme source per theme.
 *
 * Playwright is an OPTIONAL peer: the core stays dependency-free, and this
 * command explains itself when the peer is missing instead of failing weird.
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, relative } from "node:path";

import { DOCS_ROOT, REPO_ROOT } from "../config.js";
import { walkDiagramSources, targetPathFor, type DiagramError } from "./build.js";
import { PREVIEW_CLOSE, PREVIEW_OPEN } from "./dsl.js";

/**
 * Capture budget. A tall doc-mode page can reach six figures of pixels, which
 * decodes to gigabytes in an image viewer, so every capture is scaled to fit.
 */
const MAX_W = 2000;
const MAX_H = 6000;

export type ImageTheme = "dark" | "light";

export interface ImagesResult {
  written: string[];
  /** Sources that gained/refreshed their `![preview]` line. */
  embedded: string[];
  errors: DiagramError[];
}

const BLOCK_RE = /<!-- okf-d:preview -->[\s\S]*?<!-- \/okf-d:preview -->\n?/;

/**
 * Point a `*.diagram.md` source at its own rendered PNG, just under the H1.
 * Editors that render markdown (Zed's preview, GitHub) then show the real
 * diagram above its source. The DSL parser ignores `![...]` lines, so this is
 * round-trip safe. Idempotent: an existing preview line is replaced.
 */
function embedPreview(src: string, png: string, html: string): boolean {
  if (!src.toLowerCase().endsWith(".md")) return false;
  const block = [
    PREVIEW_OPEN,
    `![okf-d preview](${basename(png)})`,
    "",
    `**[Open the interactive canvas](${basename(html)})** - pan, zoom, hover a box to`,
    "spotlight its arrows, switch theme. Regenerate both with `okf diagram --images`.",
    PREVIEW_CLOSE,
  ].join("\n");
  const body = readFileSync(src, "utf8");
  if (BLOCK_RE.test(body)) {
    const next = body.replace(BLOCK_RE, block + "\n");
    if (next === body) return false;
    writeFileSync(src, next);
    return true;
  }
  const lines = body.split("\n");
  const h1 = lines.findIndex((l) => l.startsWith("# "));
  if (h1 === -1) return false;
  lines.splice(h1 + 1, 0, "", block);
  writeFileSync(src, lines.join("\n"));
  return true;
}

interface MinimalPage {
  goto(url: string): Promise<unknown>;
  waitForFunction(fn: string, arg?: unknown, opts?: { timeout?: number }): Promise<unknown>;
  waitForTimeout(ms: number): Promise<void>;
  evaluate(fn: string | ((arg: never) => unknown), arg?: unknown): Promise<unknown>;
  locator(sel: string): { screenshot(opts: { path: string }): Promise<unknown> };
}

export async function exportImages(
  themes: ImageTheme[],
  root: string = DOCS_ROOT,
  embed = false,
): Promise<ImagesResult> {
  const res: ImagesResult = { written: [], embedded: [], errors: [] };
  let chromium: {
    launch(): Promise<{ newPage(o?: unknown): Promise<MinimalPage>; close(): Promise<void> }>;
  };
  try {
    // indirect specifier: the optional peer must not be a compile-time
    // dependency, so a clean install without playwright still type-checks
    const mod = "playwright";
    ({ chromium } = (await import(mod)) as unknown as { chromium: typeof chromium });
  } catch {
    res.errors.push({
      file: "(setup)",
      message:
        'PNG export needs the optional peer "playwright" (npm i -D playwright && npx playwright install chromium)',
    });
    return res;
  }
  const browser = await chromium.launch();
  try {
    for (const src of walkDiagramSources(root)) {
      const rel = relative(REPO_ROOT, src);
      const target = targetPathFor(src);
      if (!existsSync(target)) {
        res.errors.push({ file: rel, message: "no generated .html - run `okf diagram` first" });
        continue;
      }
      // doc-mode pages are documents: markdown preview already renders them,
      // and a full-height capture is enormous. Skip them.
      if (/^\s*var DOC_MODE=true;/m.test(readFileSync(target, "utf8"))) continue;
      // 1x: a preview is for orientation, and 2x quadruples the pixels an
      // image viewer has to decode (a 2x doc-mode capture hit ~1 GB).
      const page = await browser.newPage({
        viewport: { width: 1600, height: 1000 },
        deviceScaleFactor: 1,
      });
      try {
        await page.goto("file://" + target);
        await page.waitForFunction(
          "window.__okfd && window.__okfd.edges().length >= 0",
          undefined,
          {
            timeout: 10000,
          },
        );
        for (const theme of themes) {
          // natural scale + consistent runtime zoom so redraws stay aligned
          await page.evaluate(
            "(function(t){ window.__okfd.setTheme(t); window.__okfd.resetView(); })(" +
              JSON.stringify(theme) +
              ")",
          );
          await page.waitForTimeout(120);
          // scale the whole board down when it exceeds the budget. Done AFTER
          // the final draw, so no re-route can disagree with the geometry.
          await page.evaluate(
            "(function(w,h){ var d=document.getElementById('diagram');" +
              " var s=Math.min(1, w/d.scrollWidth, h/d.scrollHeight);" +
              " d.style.transformOrigin='0 0';" +
              " d.style.transform = s<1 ? 'scale('+s+')' : 'none'; })(" +
              MAX_W +
              "," +
              MAX_H +
              ")",
          );
          await page.waitForTimeout(60);
          const out = target.replace(/\.html$/i, `.${theme}.png`);
          await page.locator("#diagram").screenshot({ path: out });
          res.written.push(relative(REPO_ROOT, out));
          // the first requested theme is the one the source previews
          if (embed && theme === themes[0] && embedPreview(src, out, target))
            res.embedded.push(relative(REPO_ROOT, src));
        }
      } catch (e) {
        res.errors.push({ file: rel, message: `image export failed - ${(e as Error).message}` });
      } finally {
        await (page as unknown as { close(): Promise<void> }).close();
      }
    }
  } finally {
    await browser.close();
  }
  return res;
}
