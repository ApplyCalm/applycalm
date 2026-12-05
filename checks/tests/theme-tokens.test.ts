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
