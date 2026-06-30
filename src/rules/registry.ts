import { conventionRules } from "./conventions.js";
import { frontmatterRules } from "./frontmatter.js";
import type { DocRule } from "./helpers.js";

/** Document-level rules run against every doc. Link checking is a separate corpus pass. */
export const docRules: DocRule[] = [frontmatterRules, conventionRules];
