// Which elements of a read the agent may act on, with the role and name the guard decides by
// (ARCHITECTURE §4.4 and §4.5). The acts themselves run on a real tab in snapshot.e2e.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { elementsOf } from "../src/elements.ts";

const seen = (tree: string) => Object.fromEntries(elementsOf(tree));

void test("each element's line gives its ref, its role and its name", () => {
  const tree = [
    "- generic [ref=e1]:",
    '  - textbox "First name *" [ref=f1e17]',
    '  - textbox "Email" [ref=e3]: rana@example.com',
    '  - checkbox "I agree" [checked] [ref=e9] [cursor=pointer]',
    "  - iframe [ref=e8]:",
  ].join("\n");
  assert.deepEqual(seen(tree), {
    e1: { role: "generic", name: "" },
    f1e17: { role: "textbox", name: "First name *" },
    e3: { role: "textbox", name: "Email" },
    e9: { role: "checkbox", name: "I agree" },
    e8: { role: "iframe", name: "" },
  });
});

void test("a name Playwright quotes or escapes reads back as the page wrote it", () => {
  const tree = [
    "- 'button \"Apply: now\" [ref=e4]'",
    "- 'button \"Rana''s CV: upload\" [ref=e5]':",
    '- button "Say \\"hi\\"" [ref=e6]',
    '- button "Send [ref=e99]" [ref=e7]',
  ].join("\n");
  assert.deepEqual(seen(tree), {
    e4: { role: "button", name: "Apply: now" },
    e5: { role: "button", name: "Rana's CV: upload" },
    e6: { role: "button", name: 'Say "hi"' },
    e7: { role: "button", name: "Send [ref=e99]" },
  });
});

void test("text, a link's address and a line that does not parse name no element", () => {
  const tree = [
    '- text: "- button \\"Submit\\" [ref=e10]"',
    "- paragraph [ref=e11]: Sign up [ref=e12]",
    "- /url: greenhouse",
    "- 'button \"Broken [ref=e13]",
    '- button "Unclosed [ref=e14]',
    "- Button [ref=e15]",
  ].join("\n");
  assert.deepEqual(seen(tree), { e11: { role: "paragraph", name: "" } });
});
