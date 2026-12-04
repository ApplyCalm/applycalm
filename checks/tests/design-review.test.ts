import assert from "node:assert/strict";
import { test } from "node:test";
import { findDesignReviewFaults } from "../design-review.ts";

const E2E = "apps/desktop/tests/e2e";
const messagesOf = (text: string, path = `${E2E}/record.e2e.ts`) =>
  findDesignReviewFaults([{ path, text }]).map((finding) => finding.message);

void test("a wait through shown, which reviews the screen, passes", () => {
  const text = [
    'await shown(page.getByRole("button", { name: say("feed.sendIt") }));',
    "await shown(card, { timeout: STEP_MS });",
    "// Playwright's .waitFor() alone would not look at the screen.",
  ].join("\n");
  assert.deepEqual(messagesOf(text), []);
});

void test("a bare wait in an end-to-end test is a fault, on its own line or after a chain", () => {
  const text = [
    "await card.waitFor({ timeout: STEP_MS });",
    "await page",
    '  .getByRole("heading")',
    "  .waitFor();",
  ].join("\n");
  assert.deepEqual(messagesOf(text), [
    "Line 1 waits without the design review: await card.waitFor({ timeout: STEP_MS });",
    "Line 4 waits without the design review: .waitFor();",
  ]);
});

void test("shown itself, and code outside the end-to-end tests, may wait", () => {
  const wait = "await locator.waitFor(options);";
  assert.deepEqual(messagesOf(wait, `${E2E}/shown.ts`), []);
  assert.deepEqual(messagesOf(wait, "apps/desktop/tests/main/store.test.ts"), []);
  assert.deepEqual(messagesOf(wait, "packages/browser-engine/tests/tab.test.ts"), []);
  assert.equal(messagesOf(wait, `${E2E}/app.ts`).length, 1);
});
