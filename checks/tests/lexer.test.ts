import assert from "node:assert/strict";
import { test } from "node:test";
import { blankComments, tokenize } from "../lexer.ts";

const texts = (source: string) => tokenize(source).map(({ text }) => text);

void test("a quote inside a pattern opens no string", () => {
  for (const pattern of [String.raw`/^[a-z'*+\-]+$/u`, '/"/', "/`/g", String.raw`/[/'"]\/'/`])
    assert.deepEqual(texts(`const p = ${pattern}; next`), [
      "const",
      "p",
      "=",
      pattern,
      ";",
      "next",
    ]);
  assert.deepEqual(texts("return /'/.test(a)").slice(0, 2), ["return", "/'/"]);
});

void test("a division and a closing tag open no pattern", () => {
  assert.deepEqual(texts("a / b / c"), ["a", "/", "b", "/", "c"]);
  assert.deepEqual(texts("(a) / 2"), ["(", "a", ")", "/", "2"]);
  assert.deepEqual(texts("`${n++ / total} / second`; next").slice(1), [";", "next"]);
  assert.deepEqual(texts("n-- / a / b").slice(-4), ["/", "a", "/", "b"]);
  // Two signs that stand apart, or one in a string, are no `++`.
  assert.deepEqual(texts("1 + +/'/.source; next").slice(-2), [";", "next"]);
  assert.deepEqual(texts("1 - -/'/.source; next").slice(-2), [";", "next"]);
  assert.deepEqual(texts('"+" + /\'/.source; next').slice(-2), [";", "next"]);
  assert.deepEqual(texts("a + /'/.source").slice(0, 3), ["a", "+", "/'/"]);
  assert.deepEqual(texts('<p a={b} /></p> "x"').slice(-5), ["<", "/", "p", ">", "x"]);
});

void test("a template inside a template ends where it ends", () => {
  assert.deepEqual(texts("`a ${b ? `c}` : '}'} d`; next"), ["a ${b ? `c}` : '}'} d", ";", "next"]);
});

void test("a quote or a brace in a hole's pattern or comment hides no code after the template", () => {
  const after = ["import", "(", "electron", ")"];
  for (const hole of [
    String.raw`v.replaceAll(/"/g, "'")`,
    "v.split(/[`}]/)",
    "/'/.test(v)",
    "/* don't } */ v",
    "v // it's }\n",
    "{ a: /}/ }.a",
  ])
    assert.deepEqual(
      texts(`\`"\${${hole}}"\`; import("electron")`).slice(1),
      [";", ...after],
      hole,
    );
});

void test("comments become blanks, and a comment's marks inside a string stay", () => {
  assert.equal(blankComments('a = "*/*"; // b\n/* c\nd */ e'), 'a = "*/*";     \n    \n     e');
  assert.equal(
    blankComments('"https://a.example" /** Doc. */ + b'),
    '"https://a.example"             + b',
  );
  assert.equal(
    blankComments("`a ${b /* } `c` */ + `${d // e }\n}`} // f` // g"),
    "`a ${b             + `${d       \n}`} // f`     ",
  );
});
