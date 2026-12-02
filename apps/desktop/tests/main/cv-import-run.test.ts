import assert from "node:assert/strict";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { CodexGone } from "@applycalm/harness-bridge/codex/client";
import { ProviderNotConfirmed, ServerNameTaken } from "@applycalm/harness-bridge/codex/lockdown";
import {
  CodexNotFound,
  CodexNotPinned,
  CodexSignedOut,
} from "@applycalm/harness-bridge/codex/probe";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import type { ImportProposal } from "@applycalm/harness-bridge/tools/import";
import { findEntries, reasonOf } from "../../src/main/cv-import-run.ts";

// Made-up data only (AGENTS.md, rule 8).
const FILES = [{ name: "rana-support.pdf", text: "Rana Example\nSupport engineer, Orchard Lane" }];
const PROPOSAL: ImportProposal = {
  cvs: [
    {
      file: "rana-support.pdf",
      language: "en",
      name: "Support",
      title: "Support engineer",
      summary: "",
      contact: { fullName: "Rana Example", email: null, phone: null, location: null, links: [] },
      entryIds: [],
    },
  ],
  entries: [],
};
const runs = () => mkdtempSync(join(tmpdir(), "applycalm-import-runs-"));

void test("the agent's proposal comes back, and the run's folder is gone after it", async () => {
  const folder = runs();
  const harness = fakeHarness([{ name: "ac_profile_import_propose", arguments: PROPOSAL }]);
  const outcome = await findEntries(FILES, harness, folder);
  assert.deepEqual(outcome, { kind: "found", proposal: PROPOSAL });
  assert.deepEqual(readdirSync(folder), []);
});

void test("a turn that hands nothing back says so", async () => {
  const outcome = await findEntries(FILES, fakeHarness([]), runs());
  assert.deepEqual(outcome, { kind: "nothing" });
});

void test("a turn that fails before it hands anything back is not called empty", async () => {
  const outcome = await findEntries(FILES, fakeHarness([], { ended: "failed" }), runs());
  assert.deepEqual(outcome, { kind: "refused", reason: "stopped" });
});

void test("a proposal handed back before Codex stopped is kept, as the owner chose", async () => {
  const stopped = new CodexGone({ message: "Codex stopped" });
  const harness = fakeHarness([{ name: "ac_profile_import_propose", arguments: PROPOSAL }], {
    stops: stopped,
  });
  assert.deepEqual(await findEntries(FILES, harness, runs()), {
    kind: "found",
    proposal: PROPOSAL,
  });
});

void test("Codex stopping before a proposal refuses the run, as stopped", async () => {
  const harness = fakeHarness([], { stops: new CodexGone({ message: "Codex stopped" }) });
  assert.deepEqual(await findEntries(FILES, harness, runs()), {
    kind: "refused",
    reason: "stopped",
  });
});

void test("a run Codex refuses over the person's provider names that provider", async () => {
  const provider = { name: "corp", address: "https://llm.example.com/v1" };
  const harness = fakeHarness([], { fails: new ProviderNotConfirmed(provider) });
  assert.deepEqual(await findEntries(FILES, harness, runs()), { kind: "provider", provider });
});

void test("each way Codex can refuse a run has a reason the page can show", () => {
  assert.equal(reasonOf(new CodexNotFound({ message: "spawn codex ENOENT" })), "codexMissing");
  assert.equal(reasonOf(new CodexNotPinned({ found: "codex-cli 0.174.0" })), "codexVersion");
  assert.equal(reasonOf(new CodexSignedOut()), "signedOut");
  assert.equal(reasonOf(new ProviderNotConfirmed({ name: null, address: "x" })), "provider");
  assert.equal(reasonOf(new ServerNameTaken({ name: "applycalm" })), "serverName");
  assert.equal(reasonOf(new CodexGone({ message: "Codex stopped" })), "stopped");
});

void test("an error that is not Codex's is the app's own, and rises", () => {
  assert.throws(() => reasonOf(new TypeError("a bug")), TypeError);
});
