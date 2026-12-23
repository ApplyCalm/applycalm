// The person's change or removal of a queued message (docs/T3_FEATURES.md §3): the main process
// says whether the message still was queued, and the page reads the application again either way.
import assert from "node:assert/strict";
import { test } from "node:test";
import { shownMessages } from "@applycalm/core/attachments";
import { keepMessage } from "@applycalm/core/messages";
import { startRun } from "@applycalm/core/runs";
import { editQueued, removeQueued } from "../../src/main/job-queued.ts";
import { messagesTo } from "../../src/main/job-told.ts";
import { inWorkspace, setup } from "./job-run-setup.ts";

// Made-up data only (AGENTS.md, rule 8).
void test("a queued message is changed or removed, and one a turn took is left as the turn read it", () =>
  inWorkspace(async (workspace, folder) => {
    const { application } = await setup(workspace, folder, () => assert.fail("no turn runs"));
    const heard: number[] = [];
    const changed = (id: number) => heard.push(id);
    const services = { workspace, changed, files: { folder }, runs: { onItsWay: () => false } };
    await workspace(keepMessage(application, "Lead with the map work."));
    await workspace(keepMessage(application, "I can start in March."));
    const queued = await workspace(shownMessages(application));
    const named = queued.map(({ queued: message = 0, sentAt }) => ({
      application: String(application),
      message,
      sentAt,
    }));
    const [first, second] = named;
    assert.ok(first && second);
    const texts = async () => (await workspace(shownMessages(application))).map(({ text }) => text);
    assert.equal(await editQueued(services, { ...first, text: "Lead with Lumen Atlas." }), true);
    assert.equal(await removeQueued(services, second), true);
    assert.equal(await removeQueued(services, second), false);
    assert.deepEqual(await texts(), ["Lead with Lumen Atlas."]);
    await workspace(startRun(application, "codex"));
    const next = { workspace, folder, appLanguage: () => "en" as const, changed };
    const { newMessages } = await messagesTo(next, application);
    assert.deepEqual(newMessages, ["Lead with Lumen Atlas."]);
    heard.length = 0;
    assert.equal(await editQueued(services, { ...first, text: "Never mind." }), false);
    assert.equal(await removeQueued(services, first), false);
    assert.deepEqual(await texts(), ["Lead with Lumen Atlas."]);
    // The page that asked too late reads the application again, and shows the message as read.
    assert.deepEqual(heard, [application, application]);
  }));
