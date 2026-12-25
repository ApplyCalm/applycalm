// The person's /clear (docs/T3_FEATURES.md §3) in the main process: the next turn is told nothing
// from before it, and the page reads the application again only when something was cleared.
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildHandoverBrief } from "@applycalm/core/helpers";
import { keepSteered } from "@applycalm/core/message-steer";
import { keepMessage, toldMessages } from "@applycalm/core/messages";
import { addRunEvent, endRun, startRun } from "@applycalm/core/runs";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { clearSaid } from "../../src/main/job-clear.ts";
import { messagesTo } from "../../src/main/job-told.ts";
import { storedJob } from "../../src/main/stored-job.ts";
import { partsOf, placesOf } from "../../src/renderer/workspace/live-messages.ts";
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

void test("what the feed shows above the line is what no later turn is told, however late it was read", () =>
  inWorkspace(async (workspace, folder) => {
    const { application } = await setup(workspace, folder, () => assert.fail("no turn runs"));
    const services = { workspace, changed: () => undefined };
    const next = { ...services, folder, appLanguage: () => "en" as const };
    const queue = async (text: string) => {
      const message = await workspace(keepMessage(application, text));
      const { sentAt } = (await workspace(storedJob(application))).messages.at(-1) ?? {};
      return { message, sentAt: sentAt ?? "", text };
    };
    await queue("Read first.");
    const first = await workspace(startRun(application, "codex"));
    await messagesTo(next, application);
    await workspace(endRun(first, "ended"));
    await queue("Taken late.");
    const run = await workspace(startRun(application, "antigravity"));
    const early = await queue("Sent in before.");
    assert.equal(await clearSaid(services, String(application)), true);
    const { at: line = "" } = (await workspace(storedJob(application))).clears[0] ?? {};
    await workspace(keepSteered(application, { ...early, run, said: 0, at: Date.parse(line) - 1 }));
    await messagesTo(next, application);
    const late = await queue("Sent in after.");
    await workspace(keepSteered(application, { ...late, run, said: 0, at: Date.parse(line) + 1 }));
    await workspace(endRun(run, "ended"));
    const stored = await workspace(storedJob(application));
    const feed = placesOf(stored, 0).map(({ item }) => (item.kind === "person" ? item.text : ""));
    const above = feed.slice(0, feed.indexOf(""));
    assert.deepEqual(above.toSorted(), ["Read first.", "Sent in before.", "Taken late."]);
    assert.deepEqual(feed.slice(feed.indexOf("") + 1), ["Sent in after."]);
    const { messages } = await workspace(toldMessages(application));
    assert.deepEqual(messages, ["Sent in after."]);
  }));

void test("the feed's line and a helper's brief agree when the clock was set back before the clear", () =>
  inWorkspace(async (workspace, folder) => {
    const { application } = await setup(workspace, folder, () => assert.fail("no turn runs"));
    const run = await workspace(startRun(application, "codex"));
    const said = (text: string) => addRunEvent(run, { kind: "agent", text });
    const anHourOn = TestClock.setTime(Date.now() + 3_600_000);
    await workspace(
      anHourOn.pipe(Effect.andThen(said("I led with it.")), Effect.provide(TestClock.layer())),
    );
    const services = { workspace, changed: () => undefined };
    assert.equal(await clearSaid(services, String(application)), true);
    await workspace(said("Shorter now."));
    const { runs, clears } = await workspace(storedJob(application));
    const under = runs.flatMap((each) => {
      const parts = partsOf(clears, each);
      return each.events.flatMap((event, index) =>
        event.kind === "agent" && parts[index] === clears.length ? [event.text] : [],
      );
    });
    assert.deepEqual(under, ["Shorter now."]);
    const { recentMessages } = await workspace(buildHandoverBrief(application));
    assert.deepEqual(recentMessages, [{ who: "agent", text: "Shorter now." }]);
  }));
