// The CV import the main process keeps, on a fresh workspace with a made-up CV and a scripted AI.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ProviderNotConfirmed } from "@applycalm/harness-bridge/codex/lockdown";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import type { ImportProposal } from "@applycalm/harness-bridge/tools/import";
import { importFlow } from "../../src/main/cv-import-flow.ts";
import { keptImport } from "../../src/main/cv-import-kept.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import { settingsKeeper } from "../../src/main/settings-store.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import type { ImportState } from "../../src/shared/import-state.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { tempFolder } from "../temp-folder.ts";

export const LIMIT = { timeout: 20_000 };
// Made-up data only (AGENTS.md, rule 8), the CV engine's own test file.
export const FILE = "rana.pdf";
export const BYTES = new Uint8Array(
  readFileSync(
    join(import.meta.dirname, "../../../../packages/resume-engine/tests/fixtures/cv.pdf"),
  ),
);
export const HELP = {
  id: "help",
  type: "project",
  org: "Orchard Lane",
  title: "Help pages",
  startDate: null,
  endDate: null,
  bullets: ["Wrote the help pages people read first."],
  skills: ["Writing"],
  files: [FILE],
} as const;
const PROPOSAL: ImportProposal = {
  cvs: [
    {
      file: FILE,
      language: "en",
      name: "Support",
      title: "Support engineer",
      summary: "",
      contact: { fullName: "Rana Example", email: null, phone: null, location: null, links: [] },
      entryIds: ["help"],
    },
  ],
  entries: [HELP],
};
const PROPOSE = [{ name: "ac_profile_import_propose", arguments: PROPOSAL }];
export const SAVE = {
  cvs: [{ file: FILE, name: "Support", title: "Support engineer" }],
  contact: {},
  keep: ["help"],
};
export const SETTINGS: Settings = { language: "en", appearance: "system" };
export const finds = () => fakeHarness(PROPOSE);
export const asks = () =>
  fakeHarness([], {
    fails: new ProviderNotConfirmed({ name: null, address: "https://llm.example.com/v1" }),
  });

/** An import on a fresh workspace, whose runs use the harness `harness` gives for each. */
export function importOn(
  harness: () => ReturnType<typeof fakeHarness>,
  starts: Settings = SETTINGS,
  draft?: NonNullable<Parameters<typeof keptImport>[0]["draft"]>,
) {
  const folder = tempFolder("import-kept");
  const workspace = openWorkspace(join(folder, "workspace"));
  const settings = settingsKeeper(join(folder, "settings.json"), starts);
  const agentOf = () => runAgent(folder, settings.current(), undefined);
  const flow = importFlow({
    harness,
    runs: folder,
    agentOf,
    settings: settings.current,
    recipientRevision: settings.recipientRevision,
    workspace,
    folder: join(folder, "workspace"),
  });
  const heard: (string | null)[] = [];
  // What a test does each time the import tells that it moved on.
  const hears: (() => void)[] = [];
  const gone = new Set<number>();
  // What a Save waits for before it writes, when a test holds it.
  const hold: { until: Promise<unknown> } = { until: Promise.resolve() };
  const kept = keptImport({
    flow,
    atWork: async (id) => {
      await hold.until;
      return !gone.has(id);
    },
    changed: () => {
      heard.push(kept.status());
      for (const hear of hears) hear();
    },
    ...(draft === undefined ? {} : { draft }),
  });
  settings.onSaved(kept.settingsSaved);
  const add = (name = FILE) => kept.change((files) => files.add([{ name, bytes: BYTES }]));
  const use = settings.edit;
  return { kept, workspace, heard, hears, gone, hold, add, settings, agentOf, use };
}

/** A harness that works until the test ends it, and tells once it is at work. */
export function working() {
  const atWork = Promise.withResolvers<void>();
  const harness = () =>
    fakeHarness(PROPOSE, { waits: true }, undefined, () => {
      atWork.resolve();
      return Promise.resolve();
    });
  return { harness, atWork: atWork.promise };
}

export const reviewIn = ({ phase }: ImportState) => {
  assert.equal(phase.kind, "review");
  if (phase.kind !== "review") throw new Error("No review");
  return phase;
};
