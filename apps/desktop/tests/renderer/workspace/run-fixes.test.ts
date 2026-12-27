// The way out each end of a run and each refused import offers: Install, the page in Settings that
// has the fix, or the agent menu.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fixesOf } from "../../../src/renderer/workspace/run-fixes.ts";

const AGENT = { kind: "agent" } as const;
const run = { menu: true } as const;
const imported = { menu: false } as const;

void test("a missing tool offers its own install, then another agent", () => {
  assert.deepEqual(fixesOf("codexMissing", run), [{ kind: "install", provider: "codex" }, AGENT]);
  assert.deepEqual(fixesOf("cliMissing", { ...run, cli: "kiro" }), [
    { kind: "install", provider: "kiro" },
    AGENT,
  ]);
});

void test("a run that found no CV offers the page that adds one", () => {
  assert.deepEqual(fixesOf("noCv", run), [{ kind: "addCv" }]);
});

void test("a tool that failed opens its own page in Settings", () => {
  assert.deepEqual(fixesOf("cliFailed", { ...imported, cli: "claude" }), [
    { kind: "open", provider: "claude" },
    AGENT,
  ]);
  assert.deepEqual(fixesOf("piFailed", run), [{ kind: "open", provider: "pi" }, AGENT]);
  assert.deepEqual(fixesOf("openCodeFailed", run), [{ kind: "open", provider: "opencode" }, AGENT]);
});

void test("an account's changed folder opens that account, where Remove is", () => {
  const account = "a1";
  for (const reason of ["homeChanged", "accountFolderChanged"] as const)
    assert.deepEqual(fixesOf(reason, { ...run, account }), [
      { kind: "open", provider: "codex", account },
      AGENT,
    ]);
});

void test("a fault of Codex's own folder opens the page with Add account, whichever account ran", () => {
  for (const reason of ["signInLocked", "serverName", "folderUnusable"] as const)
    assert.deepEqual(fixesOf(reason, { ...run, account: "a1" }), [
      { kind: "open", provider: "codex" },
      AGENT,
    ]);
});

void test("the fault of an added account opens the page of that account", () => {
  const account = "claude-1";
  const open = { kind: "open", provider: "claude", account } as const;
  for (const reason of ["cliFailed", "cliMissing"] as const)
    assert.deepEqual(fixesOf(reason, { ...run, cli: "claude", account }), [open, AGENT]);
  assert.deepEqual(fixesOf("cliEffort", { ...imported, cli: "claude", account }), [open]);
  assert.deepEqual(fixesOf("piFailed", { ...run, account: "pi-1" }), [
    { kind: "open", provider: "pi", account: "pi-1" },
    AGENT,
  ]);
});

void test("an account at its usage limit offers another agent", () => {
  assert.deepEqual(fixesOf("usageLimit", run), [AGENT]);
  assert.deepEqual(fixesOf("usageLimit", imported), [AGENT]);
});

void test("a level Pi refused is changed in the agent menu, or in Settings for an import", () => {
  assert.deepEqual(fixesOf("piEffort", run), [{ kind: "menu" }]);
  assert.deepEqual(fixesOf("piEffort", imported), [{ kind: "open", provider: "pi" }]);
});

void test("so is a level OpenCode or a command line tool refused, on that provider's own page", () => {
  for (const [reason, provider] of [
    ["openCodeEffort", "opencode"],
    ["cliEffort", "claude"],
  ] as const) {
    const cli = "claude";
    assert.deepEqual(fixesOf(reason, { ...run, cli }), [{ kind: "menu" }]);
    assert.deepEqual(fixesOf(reason, { ...imported, cli }), [{ kind: "open", provider }]);
  }
});

void test("an end that Try again or Sign in settles offers no other way", () => {
  for (const reason of ["stopped", "signedOut", "cliSignedOut", "byPerson"] as const)
    assert.deepEqual(fixesOf(reason, run), []);
});
