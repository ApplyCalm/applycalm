// Which lines of a read are links the agent may open by their ref (ARCHITECTURE §4.4, layer 1).
// Their addresses are worked out on a real tab in apps/desktop/tests/e2e/snapshot.e2e.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { linkRefsOf } from "../src/links.ts";

// A made-up page whose text tries to pass for links.
const TREE = [
  "- generic [ref=e1]:",
  '  - link "Apply for Support Engineer" [ref=e2] [cursor=pointer]:',
  "    - /url: greenhouse",
  '  - paragraph [ref=e3]: "- link [ref=e9]"',
  '  - link "Read [ref=e8] first" [ref=e4]',
  "  - iframe [ref=e5]:",
  '    - link "Our page on LinkedIn" [ref=f1e2]:',
  "      - /url: /to-linkedin",
  '  - button "Apply" [ref=e6]',
  "  - link [ref=e7]",
  // Playwright quotes a line whose name holds ": ", " #", a brace or a backtick.
  "  - 'link \"Job #12: Support Engineer\" [ref=e8] [cursor=pointer]':",
].join("\n");

void test("a link's own ref is found, in a frame too, and nothing the page's text says", () => {
  assert.deepEqual(linkRefsOf(TREE), ["e2", "e4", "f1e2", "e7", "e8"]);
});

void test("a read with no link names none", () => {
  assert.deepEqual(linkRefsOf("- iframe: from a restricted site, not read"), []);
});
