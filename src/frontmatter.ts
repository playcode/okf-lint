/** CRLF/BOM-safe YAML-frontmatter parsing for the small subset OKF uses. */

import { readFileSync } from "node:fs";
import { basename } from "node:path";

import type { Frontmatter } from "./types.js";

/** Read a file as UTF-8, stripping a BOM and normalizing CRLF -> LF. */
export function readDoc(absPath: string): string {
  return normalize(readFileSync(absPath, "utf8"));
}

export function normalize(content: string): string {
  return content.replace(/^﻿/, "").replace(/\r\n/g, "\n");
}

/**
 * Parse the leading frontmatter block. A block must be the very first line (`---`),
 * have a closing `---`, AND contain at least one `key: value` line - the last
 * condition distinguishes frontmatter from a doc that merely opens with a `---`
 * thematic break and has another `---` later in the body.
 *
 * Duplicate keys are recorded (last value wins, but the repeat is surfaced as a
 * silent-corruption signal) rather than silently collapsed.
 */
export function parseFrontmatter(content: string): Frontmatter {
  const text = normalize(content);
  const empty: Frontmatter = {
    data: {},
    duplicateKeys: [],
    body: text,
    hadFrontmatter: false,
    keyLines: {},
    rawLines: [],
  };
  if (!text.startsWith("---\n")) return empty;

  const lines = text.split("\n");
  let close = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === "---") {
      close = i;
      break;
    }
  }
  if (close === -1) return empty;

  const data: Record<string, string | string[]> = {};
  const keyLines: Record<string, number> = {};
  const seen = new Set<string>();
  const duplicateKeys: string[] = [];
  let sawKey = false;

  for (let i = 1; i < close; i++) {
    const line = lines[i];
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    const m = /^([A-Za-z0-9_-]+):\s?(.*)$/.exec(line);
    if (!m) continue; // nested / continuation / prose lines
    const key = m[1];
    sawKey = true;
    if (seen.has(key) && !duplicateKeys.includes(key)) duplicateKeys.push(key);
    seen.add(key);
    data[key] = parseScalar(m[2].trim());
    keyLines[key] = i + 1; // 1-based
  }

  if (!sawKey) return empty; // delimited block with no keys == thematic break

  return {
    data,
    duplicateKeys,
    body: lines.slice(close + 1).join("\n"),
    hadFrontmatter: true,
    keyLines,
    rawLines: lines.slice(1, close),
  };
}

function parseScalar(raw: string): string | string[] {
  if (raw.startsWith("[") && raw.endsWith("]")) {
    const inner = raw.slice(1, -1).trim();
    if (!inner) return [];
    return inner.split(",").map((s) => unquote(s.trim()));
  }
  return unquote(raw);
}

/** Strip wrapping quotes only when the whole scalar is balanced-wrapped. */
function unquote(s: string): string {
  if (
    s.length >= 2 &&
    ((s[0] === '"' && s.at(-1) === '"') || (s[0] === "'" && s.at(-1) === "'"))
  ) {
    return s.slice(1, -1);
  }
  return s;
}

/** Serialize a scalar for frontmatter, quoting only when needed to stay valid YAML. */
export function serializeScalar(value: string): string {
  if (value === "" || /[:#'"[\]{}]|^\s|\s$|^[>|&*!%@`]/.test(value)) {
    return JSON.stringify(value);
  }
  return value;
}

/**
 * Ensure a `type` line in the frontmatter. We only ever stamp `type`; descriptions
 * are written by humans. Idempotent: a second run is a no-op because the file then
 * has a non-empty type and the caller skips it.
 */
export function upsertType(
  content: string,
  fm: Frontmatter,
  type: string,
): string {
  const typeLine = `type: ${serializeScalar(type)}`;
  if (!fm.hadFrontmatter) {
    return ["---", typeLine, "---", "", normalize(content)].join("\n");
  }
  const lines = normalize(content).split("\n");
  lines.splice(1, 0, typeLine); // inject right after the opening '---'
  return lines.join("\n");
}

/** Insert a frontmatter key with a value, only when the key is absent. Returns null if present. */
export function insertKeyIfAbsent(
  content: string,
  fm: Frontmatter,
  key: string,
  value: string,
): string | null {
  if (key in fm.data) return null;
  if (!fm.hadFrontmatter) {
    return [
      "---",
      `${key}: ${serializeScalar(value)}`,
      "---",
      "",
      normalize(content),
    ].join("\n");
  }
  const lines = normalize(content).split("\n");
  // Insert just before the closing delimiter of the frontmatter block.
  let close = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === "---") {
      close = i;
      break;
    }
  }
  if (close === -1) return null;
  lines.splice(close, 0, `${key}: ${serializeScalar(value)}`);
  return lines.join("\n");
}

/** Derive a human title from the first markdown H1, or the filename. */
export function deriveTitle(fm: Frontmatter, absPath: string): string {
  const explicit = fm.data.title;
  if (typeof explicit === "string" && explicit) return explicit;
  const h1 = /^#\s+(.+)$/m.exec(fm.body);
  if (h1) return h1[1].trim();
  return basename(absPath, ".md");
}
