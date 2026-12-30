import assert from "node:assert/strict";
import { test } from "node:test";
import { blankComments, blankStrings, tokenize } from "../lexer.ts";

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

void test("a quote with no partner on its line opens no string, so the next line is read", () => {
  const code = `<p>Don't</p>;\ntest.skip("x");`;
  assert.equal(blankStrings(code), `<p>Don't</p>;\ntest.skip(" ");`);
  assert.equal(blankStrings('a("b\\\nc");\nd();'), 'a("  \n ");\nd();');
});

void test("a slash after a tag, or after a name that is no keyword, starts no pattern", () => {
  for (const code of [
    "<div><Picker<Provider> />{t(key)}</div>",
    "<span>{a}</span> / <span>{t(key)}</span>",
    "<p>{a}</p><p>{t(key)}</p>",
    "a.in / t(key) + a.of / b",
  ])
    assert.equal(blankStrings(code), code);
  assert.equal(blankStrings("const f = () => /t(k)/u;"), "const f = () =>        ;");
});

void test("the address of a page in a tag's text starts no comment", () => {
  const code = '<a>https://example.com</a> <b className="ml-2" />';
  assert.equal(blankComments(`${code} // Why.`), `${code}        `);
});

void test("a tag's attribute runs to its next quote, over lines and past a backslash", () => {
  assert.equal(blankStrings(`<a title="C:\\" b={t("x")} />`), `<a title="   " b={t(" ")} />`);
  assert.equal(
    blankStrings(`<a title='one\ntwo "' />;\nb("c");`),
    `<a title='   \n     ' />;\nb(" ");`,
  );
  assert.equal(blankStrings('const a = "b\\"c";'), 'const a = "    ";');
});

void test("a colon before two slashes starts no address when a space follows them", () => {
  assert.equal(blankComments("default:// note /*\na();"), `default:${" ".repeat(10)}\na();`);
});

void test("an attribute that holds only = makes no arrow of the > after it", () => {
  const code = '<Tag op="=">/{t(key)}/</Tag>';
  assert.equal(blankStrings(code), '<Tag op=" ">/{t(key)}/</Tag>');
});
