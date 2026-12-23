import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { listOriginals } from "@applycalm/core/cv-originals";
import { listEntries } from "@applycalm/core/profile";
import { ProviderNotConfirmed } from "@applycalm/harness-bridge/codex/lockdown";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import type { ImportProposal } from "@applycalm/harness-bridge/tools/import";
import { providerStore } from "../../src/main/codex-provider.ts";
import { importFlow } from "../../src/main/cv-import-flow.ts";
import type { ConfirmedProvider } from "../../src/main/cv-import-run.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import { settingsKeeper } from "../../src/main/settings-store.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import type { Settings } from "../../src/shared/settings.ts";

// Made-up data only (AGENTS.md, rule 8).
const FILE = "rana-support.pdf";
const GIVEN = new TextEncoder().encode("%PDF-1.7 the file as Rana keeps it");
const FILES = [
  {
    name: FILE,
    kind: "pdf" as const,
    bytes: GIVEN,
    text: "Rana Example\nSupport engineer, Orchard Lane, 2021",
  },
];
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

const WORK = { id: "codex-33333333-3333-4333-8333-333333333333", name: "Work" };
const SIDE = { id: "codex-44444444-4444-4444-8444-444444444444", name: "Side" };
/** Settings that run applications with Work. */
const SETTINGS: Settings = {
  language: "en",
  appearance: "system",
  codexAccounts: [WORK, SIDE],
  codexAccount: WORK.id,
};

/**
 * A flow on a fresh workspace, with the fake harness `harness` gives for each run, whose runs use
 * the account Settings names as each starts. `use` changes the Settings. `reading` runs as the
 * flow opens the workspace, when given.
 */
function flowOn(
  harness: (confirmed: ConfirmedProvider | undefined) => ReturnType<typeof fakeHarness>,
  reading?: () => void,
) {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-import-flow-"));
  for (const { id } of SETTINGS.codexAccounts ?? [])
    mkdirSync(join(folder, "codex-accounts", id), { recursive: true });
  const workspace = openWorkspace(join(folder, "workspace"));
  const read: Workspace = (effect) => {
    reading?.();
    return workspace(effect);
  };
  const settings = settingsKeeper(join(folder, "settings.json"), SETTINGS);
  const flow = importFlow({
    harness,
    runs: folder,
    agentOf: () => runAgent(folder, settings.current(), undefined),
    settings: settings.current,
    recipientRevision: settings.recipientRevision,
    workspace: read,
    folder: join(folder, "workspace"),
  });
  const use = (next: Settings) => settings.edit(() => next);
  const storeOf = (account: string) =>
    providerStore(runAgent(folder, { ...SETTINGS, codexAccount: account }, undefined).providerFile);
  /** The provider kept for `account`. */
  const providerOf = (account: string) => storeOf(account).read();
  const keep = (account: string, provider: ConfirmedProvider) => storeOf(account).write(provider);
  return { flow, workspace, folder: join(folder, "workspace"), use, providerOf, keep };
}

void test("Read my CVs hands back the review, and Save keeps what was ticked, once", async () => {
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

void test("Save keeps the file the run read, byte for byte, and the agent gets its text alone", async () => {
  const { flow, workspace, folder } = flowOn(() => fakeHarness(PROPOSE));
  const files = [...FILES];
  await flow.find(files);
  // What the person adds or removes after the run read the files changes nothing of this Save.
  files.pop();
  assert.deepEqual(await flow.save(SAVE), { kind: "saved" });
  const [original] = [...(await workspace(listOriginals(folder))).values()];
  assert.equal(original?.name, FILE);
  assert.equal(original?.goes, true);
  assert.deepEqual(
    new Uint8Array(readFileSync(join(folder, "cvs", String(original?.cv), FILE))),
    GIVEN,
  );
});

void test("a run that ends after the import started again leaves nothing to save", async () => {
  const { flow, workspace } = flowOn(() => fakeHarness(PROPOSE));
  const left = flow.find(FILES);
  flow.reset();
  await left;
  assert.deepEqual(await flow.save(SAVE), { kind: "refused" });
  assert.equal((await workspace(listEntries)).length, 0);
});

void test("a Stop ends the run at work, and what it found is not kept for Save", async () => {
  // The person presses Stop once the tool has taken the proposal, while the turn goes on.
  const press = new AbortController();
  const { flow, workspace } = flowOn(() =>
    fakeHarness(PROPOSE, { waits: true }, undefined, () => {
      press.abort();
      return Promise.resolve();
    }),
  );
  press.signal.addEventListener("abort", () => flow.stop());
  assert.deepEqual(await flow.find(FILES), { kind: "cancelled" });
  assert.deepEqual(await flow.save(SAVE), { kind: "refused" });
  assert.equal((await workspace(listEntries)).length, 0);
});

void test("a Stop pressed as the run ends keeps nothing either", async () => {
  // The turn has ended with a proposal, and the person presses Stop while the review is built.
  const press = new AbortController();
  const { flow, workspace } = flowOn(
    () => fakeHarness(PROPOSE),
    () => press.abort(),
  );
  press.signal.addEventListener("abort", () => flow.stop());
  assert.deepEqual(await flow.find(FILES), { kind: "cancelled" });
  assert.deepEqual(await flow.save(SAVE), { kind: "refused" });
  assert.equal((await workspace(listEntries)).length, 0);
});

void test("a Stop pressed as Find's answer is on its way leaves nothing for Save", async () => {
  const { flow, workspace } = flowOn(() => fakeHarness(PROPOSE));
  assert.equal((await flow.find(FILES)).kind, "found");
  flow.stop();
  assert.deepEqual(await flow.save(SAVE), { kind: "refused" });
  assert.equal((await workspace(listEntries)).length, 0);
});

void test("a new import ends the run an earlier visit left at work, which hands nothing back", async () => {
  // The person left the page while the agent sorted, and opened the import again.
  const press = new AbortController();
  const { flow } = flowOn(() =>
    fakeHarness(PROPOSE, {}, undefined, () => {
      press.abort();
      return Promise.resolve();
    }),
  );
  press.signal.addEventListener("abort", () => flow.reset());
  assert.deepEqual(await flow.find(FILES), { kind: "cancelled" });
});

void test("a Stop while the provider is confirmed ends the run after it, and keeps the provider", async () => {
  const { flow, providerOf } = flowOn(asks);
  assert.equal((await flow.find(FILES)).kind, "provider");
  const confirming = flow.confirmProvider(FILES);
  flow.stop();
  assert.deepEqual(await confirming, { kind: "cancelled" });
  assert.deepEqual(await providerOf(WORK.id), { name: null, address: ADDRESS });
});

void test("a question about the provider from a run left behind confirms nothing", async () => {
  const { flow, providerOf } = flowOn(asks);
  const left = flow.find(FILES);
  flow.reset();
  await left;
  await flow.confirmProvider([]);
  assert.equal(await providerOf(WORK.id), undefined);
});

void test("a Codex confirmation cannot send a CV to OpenCode after a settings change", async () => {
  let calls = 0;
  const { flow, use, providerOf } = flowOn(() => {
    calls += 1;
    return calls === 1 ? asks() : fakeHarness(PROPOSE);
  });
  assert.equal((await flow.find(FILES)).kind, "provider");
  await use({ ...SETTINGS, openCode: { source: "direct", model: "openai/sample" } });
  assert.deepEqual(await flow.confirmProvider(FILES), { kind: "cancelled" });
  assert.equal(calls, 1);
  assert.equal(await providerOf(WORK.id), undefined);
});

void test("a late CV confirmation after switching accounts saves no consent and runs no turn", async () => {
  let calls = 0;
  const { flow, use, providerOf } = flowOn(() => {
    calls += 1;
    return asks();
  });
  assert.equal((await flow.find(FILES)).kind, "provider");
  await use({ ...SETTINGS, codexAccount: SIDE.id });
  assert.deepEqual(await flow.confirmProvider(FILES), { kind: "cancelled" });
  assert.equal(calls, 1);
  assert.equal(await providerOf(WORK.id), undefined);
  assert.equal(await providerOf(SIDE.id), undefined);
});

void test("switching back requires a fresh question, changing appearance does not", async () => {
  const { flow, use, providerOf } = flowOn((confirmed) =>
    confirmed ? fakeHarness(PROPOSE) : asks(),
  );
  assert.equal((await flow.find(FILES)).kind, "provider");
  await use({ ...SETTINGS, codexAccount: SIDE.id });
  await use(SETTINGS);
  assert.deepEqual(await flow.confirmProvider(FILES), { kind: "cancelled" });
  assert.equal(await providerOf(WORK.id), undefined);
  assert.equal((await flow.find(FILES)).kind, "provider");
  await use({ ...SETTINGS, appearance: "dark" });
  assert.equal((await flow.confirmProvider(FILES)).kind, "found");
  assert.deepEqual(await providerOf(WORK.id), { name: null, address: ADDRESS });
});

void test("a provider confirmed for an account removed since is kept for none", async () => {
  const { flow, use, providerOf } = flowOn(asks);
  assert.equal((await flow.find(FILES)).kind, "provider");
  await use({ ...SETTINGS, codexAccounts: [SIDE], codexAccount: SIDE.id });
  await flow.confirmProvider([]);
  assert.equal(await providerOf(WORK.id), undefined);
  assert.equal(await providerOf(SIDE.id), undefined);
});

void test("Save before Read my CVs saves nothing", async () => {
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
  const { flow, providerOf } = flowOn(harness);
  assert.deepEqual(await flow.find(FILES), { kind: "provider", provider: ADDRESS });
  assert.equal((await flow.confirmProvider(FILES)).kind, "found");
  assert.deepEqual(await providerOf(WORK.id), { name: null, address: ADDRESS });
  assert.equal((await flow.find(FILES)).kind, "found", "no second question");
});

// ApplyCalm cannot tell which address Amazon's service uses, so it asks before every run.
void test("a provider with no address ApplyCalm can tell is asked about before each import", async () => {
  const service = { name: "corp", address: null, service: "Amazon Bedrock", hash: "made-up" };
  const { flow, providerOf } = flowOn((confirmed) =>
    confirmed?.hash === service.hash
      ? fakeHarness(PROPOSE)
      : fakeHarness([], { fails: new ProviderNotConfirmed(service) }),
  );
  const question = { kind: "provider", provider: "Amazon Bedrock", eachTime: true };
  assert.deepEqual(await flow.find(FILES), question);
  assert.equal((await flow.confirmProvider(FILES)).kind, "found");
  assert.equal(await providerOf(WORK.id), undefined);
  assert.deepEqual(await flow.find(FILES), question);
});

void test("Read my CVs with no file read runs no turn", async () => {
  const { flow } = flowOn(() => fakeHarness([], { fails: new Error("a turn ran") }));
  assert.deepEqual(await flow.find([]), { kind: "nothing" });
});

// ApplyCalm kept a named provider without its address before it read addresses from Codex.
void test("a provider confirmed without its address is asked about once more, and then holds", async () => {
  const { flow, keep, providerOf } = flowOn((confirmed) =>
    confirmed?.address === ADDRESS
      ? fakeHarness(PROPOSE)
      : fakeHarness([], { fails: new ProviderNotConfirmed({ name: "corp", address: ADDRESS }) }),
  );
  await keep(WORK.id, { name: "corp", address: null });
  assert.deepEqual(await flow.find(FILES), { kind: "provider", provider: ADDRESS });
  assert.equal((await flow.confirmProvider(FILES)).kind, "found");
  assert.deepEqual(await providerOf(WORK.id), { name: "corp", address: ADDRESS });
  assert.equal((await flow.find(FILES)).kind, "found");
});

void test("a refusal reports its reason without requiring a pinned Codex version", async () => {
  const { flow } = flowOn(() => fakeHarness([], { ended: "failed" }));
  assert.deepEqual(await flow.find(FILES), {
    kind: "refused",
    reason: "stopped",
  });
});

void test("a quit ends the run at work, waits until it has ended, and starts none after", async () => {
  const atWork = Promise.withResolvers<void>();
  let turns = 0;
  const { flow } = flowOn(() =>
    fakeHarness(
      PROPOSE,
      { waits: true },
      () => {
        turns += 1;
        return Promise.resolve();
      },
      () => {
        atWork.resolve();
        return Promise.resolve();
      },
    ),
  );
  const steps: string[] = [];
  const finding = flow.find(FILES).then((found) => steps.push(`find ${found.kind}`));
  await atWork.promise;
  await flow.quit();
  steps.push("quit");
  await finding;
  assert.deepEqual(steps, ["find cancelled", "quit"]);
  assert.deepEqual(await flow.find(FILES), { kind: "cancelled" });
  assert.equal(turns, 1);
});

void test("a quit as the provider is confirmed waits until it is kept and the run after has ended", async () => {
  const { flow, providerOf } = flowOn(asks);
  assert.equal((await flow.find(FILES)).kind, "provider");
  const steps: string[] = [];
  const confirming = flow.confirmProvider(FILES).then((found) => steps.push(`find ${found.kind}`));
  await flow.quit();
  steps.push("quit");
  await confirming;
  assert.deepEqual(steps, ["find cancelled", "quit"]);
  assert.deepEqual(await providerOf(WORK.id), { name: null, address: ADDRESS });
});

void test("a provider confirmed once the app quits is not kept", async () => {
  const { flow, providerOf } = flowOn(asks);
  assert.equal((await flow.find(FILES)).kind, "provider");
  await flow.quit();
  assert.deepEqual(await flow.confirmProvider(FILES), { kind: "cancelled" });
  assert.equal(await providerOf(WORK.id), undefined);
});

void test("a quit with no run at work ends at once, and starts none after", async () => {
  let turns = 0;
  const { flow } = flowOn(() =>
    fakeHarness(PROPOSE, {}, () => {
      turns += 1;
      return Promise.resolve();
    }),
  );
  await flow.quit();
  assert.deepEqual(await flow.find(FILES), { kind: "cancelled" });
  assert.equal(turns, 0);
});
