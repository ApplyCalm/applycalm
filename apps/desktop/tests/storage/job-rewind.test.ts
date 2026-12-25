// The person's "Edit from here" (docs/T3_FEATURES.md §3) in the main process: when it is refused,
// and that the feed's line stands under all that no later turn is told.
import assert from "node:assert/strict";
import { test } from "node:test";
import { keepMessage } from "@applycalm/core/messages";
import { addRunEvent, endRun, startRun } from "@applycalm/core/runs";
import { rewound } from "../../src/main/job-rewind.ts";
import { messagesTo } from "../../src/main/job-told.ts";
import { storedJob } from "../../src/main/stored-job.ts";
import { partsOf, placesOf } from "../../src/renderer/workspace/live-messages.ts";
import { inWorkspace, setup } from "./job-run-setup.ts";

type Workspace = Parameters<Parameters<typeof inWorkspace>[0]>[0];

// Made-up data only (AGENTS.md, rule 8).
const readBy = (workspace: Workspace, folder: string) => ({
  workspace,
  folder,
  appLanguage: () => "en" as const,
  changed: () => undefined,
});
const FREE = {
  runs: { working: () => false, goingOn: () => false },
  held: { open: () => [], waiting: () => [] },
};

/** A message that a turn read and spoke on. */
async function heard(workspace: Workspace, folder: string, application: number, text: string) {
  const message = await workspace(keepMessage(application, text));
  const run = await workspace(startRun(application, "codex"));
  await messagesTo(readBy(workspace, folder), application);
  await workspace(addRunEvent(run, { kind: "agent", text: `On: ${text}` }));
  await workspace(endRun(run, "ended"));
  const sent = (await workspace(storedJob(application))).messages.at(-1);
  return { application: String(application), message, sentAt: sent?.sentAt ?? "" };
}

void test("it is refused while a turn works or is about to, and while a form waits for Send it", () =>
  inWorkspace(async (workspace, folder) => {
    const { application } = await setup(workspace, folder, () => assert.fail("no turn runs"));
    const of = await heard(workspace, folder, application, "Lead with the map work.");
    const changes: number[] = [];
    const services = { workspace, changed: (id: number) => changes.push(id), ...FREE };
    for (const taken of [
      { runs: { ...FREE.runs, working: () => true } },
      { runs: { ...FREE.runs, goingOn: () => true } },
      { held: { ...FREE.held, open: () => ["form"] } },
      { held: { ...FREE.held, waiting: () => ["form"] } },
    ])
      assert.equal(await rewound({ ...services, ...taken }, of), false);
    assert.deepEqual(changes, []);
    assert.equal(await rewound(services, of), true);
    assert.equal(await rewound(services, of), false);
    assert.deepEqual(changes, [application]);
  }));

void test("the line stands under what no later turn is told, and the changed message under it", () =>
  inWorkspace(async (workspace, folder) => {
    const { application } = await setup(workspace, folder, () => assert.fail("no turn runs"));
    const services = { workspace, changed: () => undefined, ...FREE };
    await heard(workspace, folder, application, "Lead with the map work.");
    const of = await heard(workspace, folder, application, "I can start in May.");
    await heard(workspace, folder, application, "Keep it short.");
    assert.equal(await rewound(services, of), true);
    await heard(workspace, folder, application, "I can start in June.");
    const stored = await workspace(storedJob(application));
    const shown = placesOf(stored, 0).map(({ item, part }) => [
      part,
      item.kind === "person" ? item.text : item.kind,
    ]);
    assert.deepEqual(shown, [
      [0, "Lead with the map work."],
      [0, "I can start in May."],
      [0, "Keep it short."],
      [0, "cleared"],
      [1, "I can start in June."],
    ]);
    const parts = stored.runs.flatMap((run) => partsOf(stored.clears, run));
    assert.equal(parts.at(-1), 1);
    assert.deepEqual((await messagesTo(readBy(workspace, folder), application)).messages, [
      "Lead with the map work.",
      "I can start in June.",
    ]);
  }));
