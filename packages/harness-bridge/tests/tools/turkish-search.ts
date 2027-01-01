// Prints what a search for "api" finds, for word-search.test.ts, which starts it as a computer set to
// Turkish. JavaScript's own fast path hides the difference in text of Latin letters alone.
import { byWords } from "../../src/tools/word-search.ts";

// Made-up data only (AGENTS.md, rule 8).
console.log(byWords(["API – تصميم", "Maps"], "api", (text) => text).join("\n"));
