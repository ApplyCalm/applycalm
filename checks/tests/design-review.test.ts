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

void test("a wait for an address, a test or a selector skips the review too", () => {
  const text = [
    'await page.waitForURL("**/workspace");',
    "await page.waitForFunction(() => document.body.dataset.ready);",
    'await page.waitForSelector("[data-part=feed]");',
    'await locator["waitFor"]({ timeout: STEP_MS });',
  ].join("\n");
  assert.deepEqual(
    messagesOf(text).map((message) => message.split(":")[0]),
    [1, 2, 3, 4].map((line) => `Line ${line} waits without the design review`),
  );
});

void test("a wait named in a string, a type or a wait for an event is no wait for the screen", () => {
  const text = [
    'void test("replaces .waitFor() with shown", () => {});',
    "const name = 'page.waitForURL(address)';",
    "const said = `uses .waitForFunction( in shown.ts`;",
    'type Options = Parameters<Locator["waitFor"]>[0];',
    'const download = page.waitForEvent("download");',
    'await opened.waitForLoadState("domcontentloaded");',
  ].join("\n");
  assert.deepEqual(messagesOf(text), []);
});

const linesOf = (text: string) =>
  messagesOf(text).map((message) => Number(/^Line (\d+)/.exec(message)?.[1]));

void test("a template with an expression in it leaves the code after it to be read", () => {
  const text = [
    "const title = `${company} opened`;",
    "await card.waitFor();",
    "const done = `done`;",
    "const label = `${await card.waitFor()}`;",
  ].join("\n");
  assert.deepEqual(linesOf(text), [2, 4]);
});

void test("a glob, a // or a quote in a string or a pattern starts nothing", () => {
  const text = [
    'await page.route("**/*", allow);',
    "await card.waitFor();",
    'await page.route("**/*.png", deny);',
    'const said = "a // b"; await card.waitFor();',
    'assert.match(said, /the person\'s "now"/); await card.waitFor();',
  ].join("\n");
  assert.deepEqual(linesOf(text), [2, 4, 5]);
});

void test("a wait split by a comment, given a type or called if present skips the review too", () => {
  const text = [
    "await card. /* the card */ waitFor();",
    "await page.waitForFunction<boolean>(() => true);",
    "await card.waitFor?.();",
    "await page.waitForNavigation();",
    'await page[ "waitForURL" ]("**/record");',
  ].join("\n");
  assert.deepEqual(linesOf(text), [1, 2, 3, 4, 5]);
});

void test("a wait called in brackets inside a string, or named in a pattern, is no wait", () => {
  const text = [
    "const said = 'locator[\"waitFor\"](options)';",
    "assert.match(source, /\\.waitFor\\(/);",
    'const quoted = `page["waitForURL"](address)`;',
  ].join("\n");
  assert.deepEqual(messagesOf(text), []);
});

void test("a wait given a type of any shape, or taken from its object, skips the review too", () => {
  const text = [
    "await page.waitForFunction<{ ready(): boolean }>(() => true);",
    "await page.waitForFunction<() => boolean>(() => true);",
    "await page.waitForFunction?.<boolean>(() => true);",
    'await page["waitForFunction"]?.<boolean>(() => true);',
    'await page["waitForFunction"]<() => boolean>(() => true);',
    "await card.waitFor.call(card);",
  ].join("\n");
  assert.deepEqual(linesOf(text), [1, 2, 3, 4, 5, 6]);
});

void test("a slash that may open a pattern or divide hides no wait either way", () => {
  const ratio = "const ratio = of / (await page.waitForFunction(() => 2));";
  assert.deepEqual(linesOf(ratio), [1]);
  assert.deepEqual(linesOf("if (ready) /^\\/*$/.test(path);\nawait card.waitFor();"), [2]);
  const counts = "const half = count++ / 2; await card.waitFor(); const third = left-- / 3;";
  assert.deepEqual(linesOf(counts), [1]);
  const halves = "const rest = (all) / 2; await card.waitFor(); const step = (all) / 4;";
  assert.deepEqual(linesOf(halves), [1]);
});

void test("a wait taken by its name, called in brackets by a member, or of an element's state", () => {
  const text = [
    "const { waitFor } = card;",
    'await card["waitFor"].call(card);',
    'await (card["waitFor"])();',
    'await handle.waitForElementState("visible");',
    "await helpers.waitFor$();",
    "const waitForOpen = true;",
  ].join("\n");
  assert.deepEqual(linesOf(text), [1, 2, 3, 4]);
});

void test("a pattern after a keyword is read as a pattern, whatever it holds", () => {
  const text = [
    "function blank(path: string) { return /^\\/*$/.test(path); }",
    "await card.waitFor();",
    "function tick(said: string) { return /`/.test(said); }",
    "await card.waitFor();",
    'function named(said: string) { return /page["waitFor"]()/.test(said); }',
  ].join("\n");
  assert.deepEqual(linesOf(text), [2, 4]);
});
