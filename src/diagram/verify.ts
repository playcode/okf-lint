/**
 * `okf diagram --verify` - mechanical quality gates for every generated canvas,
 * run in headless Chromium (optional playwright peer, like --images):
 *
 *   - every model edge is drawn, with no NaN coordinates
 *   - no routed segment passes through a card that is not its own endpoint
 *   - no label chip covers a card
 *
 * These are the invariants the router promises; verify proves them per diagram
 * instead of trusting the implementation.
 */

import { existsSync } from "node:fs";
import { relative } from "node:path";

import { DOCS_ROOT, REPO_ROOT } from "../config.js";
import { walkDiagramSources, targetPathFor, type DiagramError } from "./build.js";

export interface VerifyResult {
  /** Repo-relative targets that passed all assertions. */
  passed: string[];
  errors: DiagramError[];
}

/** In-page assertion suite; returns a list of violation strings. */
const PAGE_CHECK = `(() => {
  const S = window.__okfd;
  const edges = S.edges();
  const boxes = S.boxes();
  const out = [];
  const drawn = new Set(edges.map(e => e.from + '->' + e.to));
  S.MODEL.edges.forEach(e => { if (!drawn.has(e.from + '->' + e.to)) out.push('undrawn edge ' + e.from + '->' + e.to); });
  for (const ed of edges) {
    if (ed.pts.some(p => isNaN(p[0]) || isNaN(p[1]))) out.push('NaN in ' + ed.from + '->' + ed.to);
    for (let i = 1; i < ed.pts.length - 2; i++) {
      const x1 = ed.pts[i][0], y1 = ed.pts[i][1], x2 = ed.pts[i + 1][0], y2 = ed.pts[i + 1][1];
      for (const id of Object.keys(boxes)) {
        if (id === ed.from || id === ed.to || id === ed.ownA || id === ed.ownB) continue;
        const r = boxes[id];
        const L = r.x + 2, R = r.x + r.w - 2, T = r.y + 2, B = r.y + r.h - 2;
        let hit = false;
        if (Math.abs(x1 - x2) < 0.5) hit = x1 > L && x1 < R && Math.max(y1, y2) > T && Math.min(y1, y2) < B;
        else if (Math.abs(y1 - y2) < 0.5) hit = y1 > T && y1 < B && Math.max(x1, x2) > L && Math.min(x1, x2) < R;
        if (hit) out.push('edge ' + ed.from + '->' + ed.to + ' crosses ' + id);
      }
    }
  }
  const dg = document.getElementById('diagram');
  const dr = dg.getBoundingClientRect();
  const scale = dr.width / dg.offsetWidth;
  document.querySelectorAll('#arrows g.edge rect.lblbg').forEach(rc => {
    const b = rc.getBoundingClientRect();
    const cx1 = (b.left - dr.left) / scale, cy1 = (b.top - dr.top) / scale;
    const cx2 = (b.right - dr.left) / scale, cy2 = (b.bottom - dr.top) / scale;
    for (const id of Object.keys(boxes)) {
      const r = boxes[id];
      if (cx1 < r.x + r.w - 3 && cx2 > r.x + 3 && cy1 < r.y + r.h - 3 && cy2 > r.y + 3) {
        const g = rc.closest('g');
        out.push('label ' + g.dataset.from + '->' + g.dataset.to + ' covers ' + id);
      }
    }
  });
  return out;
})()`;

export async function verifyDiagrams(root: string = DOCS_ROOT): Promise<VerifyResult> {
  const res: VerifyResult = { passed: [], errors: [] };
  let chromium: {
    launch(): Promise<{
      newPage(o?: unknown): Promise<{
        goto(u: string): Promise<unknown>;
        waitForFunction(f: string, a?: unknown, o?: { timeout?: number }): Promise<unknown>;
        waitForTimeout(ms: number): Promise<void>;
        evaluate(f: string): Promise<unknown>;
        close(): Promise<void>;
      }>;
      close(): Promise<void>;
    }>;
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
        'verify needs the optional peer "playwright" (npm i -D playwright && npx playwright install chromium)',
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
      const page = await browser.newPage({ viewport: { width: 1800, height: 1200 } });
      try {
        await page.goto("file://" + target);
        await page.waitForFunction("window.__okfd && window.__okfd.MODEL", undefined, {
          timeout: 10000,
        });
        await page.waitForTimeout(200);
        const violations = (await page.evaluate(PAGE_CHECK)) as string[];
        if (violations.length)
          for (const v of violations) res.errors.push({ file: rel, message: v });
        else res.passed.push(relative(REPO_ROOT, target));
      } catch (e) {
        res.errors.push({ file: rel, message: `verify failed - ${(e as Error).message}` });
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
  return res;
}
