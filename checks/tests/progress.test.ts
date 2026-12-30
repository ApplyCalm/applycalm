import assert from "node:assert/strict";
import { test } from "node:test";
import { findProgressFaults } from "../progress.ts";

const file = (log: string) => `# Progress\n\n## Now\n\n## Next\n\n## Questions\n\n## Log\n\n${log}`;
const messagesOf = (text: string) => findProgressFaults(text).map((finding) => finding.message);

void test("a short file with a log in date order passes", () => {
  assert.deepEqual(messagesOf(file("- 2026-12-02 Second.\n- 2026-11-30 First.\n")), []);
});

void test("a missing heading is a fault", () => {
  const text = file("").replace("## Questions\n", "");
  assert.deepEqual(messagesOf(text), [`The heading "## Questions" is missing.`]);
});

void test("a log with the oldest line first is a fault", () => {
  const text = file("- 2026-11-30 First.\n- 2026-12-02 Second.\n");
  assert.deepEqual(messagesOf(text), ["The log is out of date order."]);
});

void test("a log of more than 30 lines is a fault", () => {
  const text = file("- 2026-11-30 Line.\n".repeat(31));
  assert.deepEqual(messagesOf(text), ["The log has 31 lines."]);
});

void test("a file over 32 KB is a fault", () => {
  const text = file(`${"x".repeat(33 * 1024)}\n`);
  assert.deepEqual(messagesOf(text), ["The file is over 32 KB."]);
});

void test("a heading that appears twice is a fault, as a rebase that keeps both sides leaves it", () => {
  const text = `${file("- 2026-12-02 Second.\n")}\n## Questions\n\n## Log\n\n- 2026-12-01 First.\n`;
  assert.deepEqual(messagesOf(text), [
    `The heading "## Questions" appears 2 times.`,
    `The heading "## Log" appears 2 times.`,
  ]);
});

void test("a heading with spaces after it is the same heading", () => {
  const text = `${file("- 2026-12-02 Second.\n")}\n## Log  \n\n- 2026-12-01 First.\n`;
  assert.deepEqual(messagesOf(text), [`The heading "## Log" appears 2 times.`]);
});

void test("the log is read under its own heading, also when Now names that heading", () => {
  const long = file("- 2026-11-30 Line.\n".repeat(31)).replace(
    "## Now\n",
    "## Now\n\nMove old lines out of ## Log, or `## Log`, by hand.\n",
  );
  assert.deepEqual(messagesOf(long), ["The log has 31 lines."]);
  assert.deepEqual(messagesOf(long.replace("\n## Log\n", "\n## Log\u00A0\n")), [
    "The log has 31 lines.",
  ]);
});
