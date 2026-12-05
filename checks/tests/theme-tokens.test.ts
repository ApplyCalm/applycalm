import assert from "node:assert/strict";
import { test } from "node:test";
import { findThemeTokenFaults } from "../theme-tokens.ts";

void test("passes when light and dark :root declare the exact same CSS custom properties", () => {
  const css = `
    :root, [data-site] {
      color-scheme: light;
      --surface: #f7f6f2;
      --ink: #1d1c1a;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        color-scheme: dark;
        --surface: #161616;
        --ink: #ededeb;
      }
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
