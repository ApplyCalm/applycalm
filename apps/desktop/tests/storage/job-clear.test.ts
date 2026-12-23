// The person's /clear (docs/T3_FEATURES.md §3) in the main process: the next turn is told nothing
// from before it, and the page reads the application again only when something was cleared.
import assert from "node:assert/strict";
import { test } from "node:test";
import { keepMessage } from "@applycalm/core/messages";
import { endRun, startRun } from "@applycalm/core/runs";
import { clearSaid } from "../../src/main/job-clear.ts";
import { messagesTo } from "../../src/main/job-told.ts";
import { storedJob } from "../../src/main/stored-job.ts";
import { inWorkspace, setup } from "./job-run-setup.ts";

// Made-up data only (AGENTS.md, rule 8).
void test("a clear is kept once, and the turn after it hears only later words", () =>
  inWorkspace(async (workspace, folder) => {
    const { application } = await setup(workspace, folder, () => assert.fail("no turn runs"));
    const heard: number[] = [];
    const changed = (id: number) => heard.push(id);
    const services = { workspace, changed };
    const next = { ...services, folder, appLanguage: () => "en" as const };
    await workspace(keepMessage(application, "Lead with the map work."));
    const first = await workspace(startRun(application, "codex"));
    await messagesTo(next, application);
    await workspace(endRun(first, "ended"));
    heard.length = 0;
    assert.equal((await workspace(storedJob(application))).canClear, true);
    assert.equal(await clearSaid(services, String(application)), true);
    assert.equal(await clearSaid(services, String(application)), false);
    assert.deepEqual(heard, [application]);
    const stored = await workspace(storedJob(application));
    assert.deepEqual([stored.canClear, stored.clears.length], [false, 1]);
    await workspace(keepMessage(application, "I can start in March."));
    await workspace(startRun(application, "codex"));
    const { messages, newMessages } = await messagesTo(next, application);
    assert.deepEqual(messages, ["I can start in March."]);
    assert.deepEqual(newMessages, ["I can start in March."]);
  }));
