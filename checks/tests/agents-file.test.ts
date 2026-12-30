import assert from "node:assert/strict";
import { test } from "node:test";
import { findAgentsFileFaults } from "../agents-file.ts";

const files = ["PROGRESS.md", "docs/CHECKS.md", "checks/main.ts"];
const scripts = ["check", "fmt"];
const messagesOf = (text: string) =>
  findAgentsFileFaults(text, files, scripts).map((finding) => finding.message);

void test("paths and commands that exist pass", () => {
  const text = "Read `PROGRESS.md` and `docs/CHECKS.md`. Run `bun run check`. See `checks/`.";
  assert.deepEqual(messagesOf(text), []);
});

void test("a path that does not exist is a fault", () => {
  assert.deepEqual(messagesOf("Read `docs/guardrails.md`."), [
    "It names the file `docs/guardrails.md`, which does not exist.",
  ]);
});

void test("a command with no script is a fault", () => {
  assert.deepEqual(messagesOf("Run `bun run verify`."), [
    'It names the command `bun run verify`, and package.json has no script "verify".',
  ]);
});

void test("a skill name, a placeholder and a commit line are not read as paths", () => {
  const text = "Use `pstack:unslop`. Write `Verified: <what you ran>`. Search with `--rtl`.";
  assert.deepEqual(messagesOf(text), []);
});

void test("a folder that does not exist is a fault", () => {
  assert.deepEqual(messagesOf("Look in `checks/` and `docs/log/`. Keep every `kept/…` branch."), [
    "It names the folder `docs/log/`, which does not exist.",
  ]);
});
