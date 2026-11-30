import { expect, test } from "bun:test";
import { findAgentsFileFaults } from "../agents-file.ts";

const files = ["PROGRESS.md", "docs/CHECKS.md", "checks/main.ts"];
const scripts = ["check", "fmt"];
const messagesOf = (text: string) =>
  findAgentsFileFaults(text, files, scripts).map((finding) => finding.message);

test("paths and commands that exist pass", () => {
  const text = "Read `PROGRESS.md` and `docs/CHECKS.md`. Run `bun run check`. See `checks/`.";
  expect(messagesOf(text)).toEqual([]);
});

test("a path that does not exist is a fault", () => {
  expect(messagesOf("Read `docs/guardrails.md`.")).toEqual([
    "It names the file `docs/guardrails.md`, which does not exist.",
  ]);
});

test("a command with no script is a fault", () => {
  expect(messagesOf("Run `bun run verify`.")).toEqual([
    'It names the command `bun run verify`, and package.json has no script "verify".',
  ]);
});

test("a skill name, a placeholder and a commit line are not read as paths", () => {
  const text = "Use `pstack:unslop`. Write `Verified: <what you ran>`. Search with `--rtl`.";
  expect(messagesOf(text)).toEqual([]);
});
