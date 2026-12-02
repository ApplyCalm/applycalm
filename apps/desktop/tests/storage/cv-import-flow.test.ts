import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { listEntries } from "@applycalm/core/profile";
import { ProviderNotConfirmed } from "@applycalm/harness-bridge/codex/lockdown";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import type { ImportProposal } from "@applycalm/harness-bridge/tools/import";
import { providerStore } from "../../src/main/codex-provider.ts";
import { importFlow } from "../../src/main/cv-import-flow.ts";
import type { ConfirmedProvider } from "../../src/main/cv-import-run.ts";
import { openWorkspace } from "../../src/main/workspace.ts";

// Made-up data only (AGENTS.md, rule 8).
const FILE = "rana-support.pdf";
const FILES = [{ name: FILE, text: "Rana Example\nSupport engineer, Orchard Lane, 2021" }];
const PROPOSAL: ImportProposal = {
  cvs: [
    {
      file: FILE,
      language: "en",
      name: "Support",
      title: "Support engineer",
      summary: "",
      contact: { fullName: "Rana Example", email: null, phone: null, location: null, links: [] },
      entryIds: ["orchard", "help"],
    },
  ],
  entries: [
    {
      id: "orchard",
      type: "role",
      org: "Orchard Lane",
      title: "Support engineer",
      startDate: "2021",
      endDate: null,
      bullets: [],
      skills: [],
      files: [FILE],
    },
    {
      id: "help",
      type: "project",
      org: "Orchard Lane",
      title: "Help pages",
      startDate: null,
      endDate: null,
      bullets: ["Wrote the help pages people read first."],
      skills: ["Writing"],
      files: [FILE],
    },
  ],
};
const PROPOSE = [{ name: "ac_profile_import_propose", arguments: PROPOSAL }];
const SAVE = {
  cvs: [{ file: FILE, name: "Support", title: "Support engineer" }],
  contact: {},
  keep: ["help"],
};
const ADDRESS = "https://llm.example.com/v1";
/** A harness whose Codex sends runs to a provider the person has not confirmed. */
const asks = () =>
  fakeHarness([], { fails: new ProviderNotConfirmed({ name: null, address: ADDRESS }) });

/** A flow on a fresh workspace, with the fake harness `harness` gives for each run. */
function flowOn(
  harness: (confirmed: ConfirmedProvider | undefined) => ReturnType<typeof fakeHarness>,
) {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-import-flow-"));
  const workspace = openWorkspace(join(folder, "workspace"));
  const providers = providerStore(join(folder, "codex-provider.json"));
  const flow = importFlow({ harness, runs: folder, providers, workspace });
  return { flow, providers, workspace };
}

void test("Find entries hands back the review, and Save keeps what was ticked, once", async () => {
  const { flow, workspace } = flowOn(() => fakeHarness(PROPOSE));
  const found = await flow.find(FILES);
  assert.equal(found.kind, "found");
  assert.deepEqual(
    found.kind === "found"
      ? found.review.groups.map((group) => group.entries.map((e) => e.id))
      : [],
    [["help"]],
  );
  assert.deepEqual(await flow.save(SAVE), { kind: "saved" });
  assert.deepEqual(await flow.save(SAVE), { kind: "refused" }, "a second Save adds nothing");
  assert.equal((await workspace(listEntries)).length, 2);
});

void test("a run that ends after the import started again leaves nothing to save", async () => {
  const { flow, workspace } = flowOn(() => fakeHarness(PROPOSE));
  const left = flow.find(FILES);
  flow.reset();
  await left;
  assert.deepEqual(await flow.save(SAVE), { kind: "refused" });
  assert.equal((await workspace(listEntries)).length, 0);
});

void test("a question about the provider from a run left behind confirms nothing", async () => {
  const { flow, providers } = flowOn(asks);
  const left = flow.find(FILES);
  flow.reset();
  await left;
  await flow.confirmProvider([]);
  assert.equal(await providers.read(), undefined);
});

void test("Save before Find entries saves nothing", async () => {
  const { flow, workspace } = flowOn(() => fakeHarness(PROPOSE));
  assert.deepEqual(await flow.save(SAVE), { kind: "refused" });
  assert.equal((await workspace(listEntries)).length, 0);
});

void test("a choice the review did not offer is refused, and Save can be pressed again", async () => {
  const { flow } = flowOn(() => fakeHarness(PROPOSE));
  await flow.find(FILES);
  assert.deepEqual(await flow.save({ ...SAVE, keep: ["orchard-elsewhere"] }), { kind: "refused" });
  assert.deepEqual(await flow.save(SAVE), { kind: "saved" });
});

void test("another provider is asked about once, then used until the setting changes", async () => {
  const harness = (confirmed: ConfirmedProvider | undefined) =>
    confirmed?.address === ADDRESS
      ? fakeHarness(PROPOSE)
      : fakeHarness([], { fails: new ProviderNotConfirmed({ name: null, address: ADDRESS }) });
  const { flow, providers } = flowOn(harness);
  assert.deepEqual(await flow.find(FILES), { kind: "provider", provider: ADDRESS });
  assert.equal((await flow.confirmProvider(FILES)).kind, "found");
  assert.deepEqual(await providers.read(), { name: null, address: ADDRESS });
  assert.equal((await flow.find(FILES)).kind, "found", "no second question");
});

void test("Find entries with no file read runs no turn", async () => {
  const { flow } = flowOn(() => fakeHarness([], { fails: new Error("a turn ran") }));
  assert.deepEqual(await flow.find([]), { kind: "nothing" });
});

void test("a refusal names the version of Codex ApplyCalm runs", async () => {
  const { flow } = flowOn(() => fakeHarness([], { ended: "failed" }));
  assert.deepEqual(await flow.find(FILES), {
    kind: "refused",
    reason: "stopped",
    version: "0.173.0",
  });
});
