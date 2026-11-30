import { expect, test } from "bun:test";
import { findProgressFaults } from "../progress.ts";

const file = (log: string) => `# Progress\n\n## Now\n\n## Next\n\n## Questions\n\n## Log\n\n${log}`;
const messagesOf = (text: string) => findProgressFaults(text).map((finding) => finding.message);

test("a short file with a log in date order passes", () => {
  expect(messagesOf(file("- 2026-12-02 Second.\n- 2026-11-30 First.\n"))).toEqual([]);
});

test("a missing heading is a fault", () => {
  const text = file("").replace("## Questions\n", "");
  expect(messagesOf(text)).toEqual([`The heading "## Questions" is missing.`]);
});

test("a log with the oldest line first is a fault", () => {
  const text = file("- 2026-11-30 First.\n- 2026-12-02 Second.\n");
  expect(messagesOf(text)).toEqual(["The log is out of date order."]);
});

test("a log of more than 30 lines is a fault", () => {
  const text = file("- 2026-11-30 Line.\n".repeat(31));
  expect(messagesOf(text)).toEqual(["The log has 31 lines."]);
});

test("a file over 32 KB is a fault", () => {
  const text = file(`${"x".repeat(33 * 1024)}\n`);
  expect(messagesOf(text)).toEqual(["The file is over 32 KB."]);
});
