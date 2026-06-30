/**
 * Pin the linter at this repository for the test suite. The tests are
 * integration-style - they reference real docs (e.g. architecture/01-overview.md)
 * via DOCS_ROOT - so they must run against the repo, not the cwd-based default
 * that production uses. This file is at packages/okf-lint/test/, so the repo
 * root is three levels up.
 */
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { setRoots } from "../src/config.js";

const here = dirname(fileURLToPath(import.meta.url));
setRoots({ root: resolve(here, "..", "..", "..") });
