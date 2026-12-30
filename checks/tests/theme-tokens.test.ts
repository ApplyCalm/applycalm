import assert from "node:assert/strict";
import { test } from "node:test";
import { findThemeTokenFaults } from "../theme-tokens.ts";

void test("passes across multiple dark media blocks and ignores print media :root rules", () => {
  const css = `
    :root, [data-site] {
      color-scheme: light;
      --surface: #f7f6f2;
      --ink: #1d1c1a;
    }
    @media print {
      :root {
        --print-only: #fff;
      }
    }
    @media (prefers-color-scheme: dark) {
      .brand-mark { opacity: 0.9; }
    }
    @media (prefers-color-scheme: dark) {
      :root { --surface: #161616; }
    }
    @media (prefers-color-scheme: dark) {
      :root { --ink: #ededeb; }
    }
  `;
  assert.deepEqual(findThemeTokenFaults("packages/ui/src/styles.css", css), []);
});

void test("fails when a token exists in light only or in dark only", () => {
  const css = `
    :root {
      --surface: #f7f6f2;
      --light-only: #ffffff;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --surface: #161616;
        --dark-only: #000000;
      }
    }
  `;
  const findings = findThemeTokenFaults("packages/ui/src/styles.css", css);
  assert.equal(findings.length, 2);
  assert.match(findings[0]?.message ?? "", /--light-only/);
  assert.match(findings[1]?.message ?? "", /--dark-only/);
});

const darkOf = (selector: string) => `
  :root { --surface: #fff; }
  @media (prefers-color-scheme: dark) { :root { --ink: #000; } ${selector} { --surface: #111; } }
  [data-paper], :root { --ink: #111; }
`;

const faultsOf = (selector: string) =>
  findThemeTokenFaults("packages/ui/src/styles.css", darkOf(selector)).map(
    ({ message }) => message,
  );

void test("a value on something inside :root is none of :root's own", () => {
  for (const selector of [":root .card", ":root > .card", ".card, :root .card"])
    assert.deepEqual(faultsOf(selector), [
      'Token "--surface" has a light value but no dark value.',
    ]);
  assert.deepEqual(faultsOf(".card, :root"), []);
});

void test("the marks of a comment inside a string hide no value", () => {
  const css = `
    :root { --mark: "/*"; --surface: #fff; }
    @media (prefers-color-scheme: dark) { :root { --mark: "*/"; } }
  `;
  assert.deepEqual(
    findThemeTokenFaults("packages/ui/src/styles.css", css).map(({ message }) => message),
    ['Token "--surface" has a light value but no dark value.'],
  );
});
