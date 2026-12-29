import assert from "node:assert/strict";
import { setImmediate } from "node:timers/promises";
import { test } from "node:test";
import { CHANNELS } from "../../src/shared/bridge.ts";
import { FIND_CHANNELS } from "../../src/shared/find-jobs.ts";
import { FOLLOW_UP_CHANNELS } from "../../src/shared/follow-ups.ts";
import { FORK_CHANNELS } from "../../src/shared/forks.ts";
import { PROFILE_CHANNELS } from "../../src/shared/profile-calls.ts";
import { SCOUT_CHANNELS } from "../../src/shared/scout.ts";
import { LIMIT_CHANNELS } from "../../src/shared/limits.ts";
import { OUTSIDE_CHANNELS } from "../../src/shared/outside-agents.ts";
import { PHONE_CHANNELS } from "../../src/shared/phones.ts";
import { SETUP_CHANNELS } from "../../src/shared/setup-calls.ts";
import { TOOL_CHANNELS } from "../../src/shared/tool-calls.ts";
import { TWO_MODEL_CHANNELS } from "../../src/shared/two-models.ts";
import { USAGE_CHANNELS } from "../../src/shared/usage.ts";
import { LINE_CHANNELS } from "../../src/shared/waiting-line.ts";
import { RENAME_PHONE, START_LINK } from "../../src/main/phone-calls.ts";
import { allOver, pageWork, type UnderWay, untilOver, workOf } from "../../src/main/under-way.ts";

void test("a quit waits for work that began while it waited, and a failure ends its own caller", async () => {
  const work: UnderWay = new Set();
  const [first, second] = [Promise.withResolvers<string>(), Promise.withResolvers<string>()];
  const failing = assert.rejects(untilOver(work, first.promise), /Made-up failure/);
  const over: string[] = [];
  const waiting = allOver(work).then(() => over.push("quit"));
  const later = untilOver(work, second.promise);
  first.reject(new Error("Made-up failure"));
  await failing;
  await setImmediate();
  assert.deepEqual(over, []);
  second.resolve("kept");
  assert.equal(await later, "kept");
  await waiting;
  assert.equal(work.size, 0);
});

void test("what the person says of a job, a page or a list of a search is waited for", () => {
  for (const channel of [FIND_CHANNELS.sayNo, FIND_CHANNELS.dropPage, FIND_CHANNELS.seen])
    assert.equal(workOf(channel), pageWork);
});

void test("a choice about a usage limit and a change of a provider in Settings are waited for", () => {
  for (const channel of [
    LIMIT_CHANNELS.wait,
    LIMIT_CHANNELS.callOff,
    LIMIT_CHANNELS.goOnWith,
    SETUP_CHANNELS.add,
    SETUP_CHANNELS.look,
    SETUP_CHANNELS.remove,
    TOOL_CHANNELS.change,
    CHANNELS.addCodexAccount,
    CHANNELS.renameCodexAccount,
    CHANNELS.colourCodexAccount,
    CHANNELS.showCodexDetails,
    CHANNELS.removeCodexAccount,
    CHANNELS.chooseCodexAccount,
  ])
    assert.equal(workOf(channel), pageWork, channel);
  for (const channel of [
    LIMIT_CHANNELS.get,
    TOOL_CHANNELS.check,
    CHANNELS.chooseCodexHome,
    CHANNELS.signInCodex,
  ])
    assert.equal(workOf(channel), undefined, channel);
});

void test("a call that keeps the person's words is waited for, and a read is not", () => {
  for (const channel of [
    CHANNELS.approveCv,
    CHANNELS.sendJobPictures,
    CHANNELS.answerQuestionPictures,
    CHANNELS.editJobMessage,
    CHANNELS.removeJobMessage,
    CHANNELS.steerJobMessage,
    CHANNELS.clearJobMessages,
    CHANNELS.rewindJobMessage,
    CHANNELS.saveContact,
    CHANNELS.saveSetupFacts,
    CHANNELS.deleteApplication,
    FIND_CHANNELS.add,
    FIND_CHANNELS.search,
    FIND_CHANNELS.confirm,
    FIND_CHANNELS.setWish,
    FIND_CHANNELS.addWish,
    FIND_CHANNELS.setFilter,
    FIND_CHANNELS.start,
    FIND_CHANNELS.forgetSite,
    PROFILE_CHANNELS.add,
    PROFILE_CHANNELS.rename,
    PROFILE_CHANNELS.choose,
    PROFILE_CHANNELS.clear,
    PROFILE_CHANNELS.remove,
    PROFILE_CHANNELS.give,
    FOLLOW_UP_CHANNELS.set,
    ...Object.values(FORK_CHANNELS),
    TWO_MODEL_CHANNELS.tailorWithTwo,
    SCOUT_CHANNELS.follow,
    SCOUT_CHANNELS.followFrom,
    SCOUT_CHANNELS.changeWords,
    SCOUT_CHANNELS.stop,
    SCOUT_CHANNELS.start,
    SCOUT_CHANNELS.dismiss,
    PHONE_CHANNELS.removePhone,
    OUTSIDE_CHANNELS.turn,
    OUTSIDE_CHANNELS.revoke,
    OUTSIDE_CHANNELS.answer,
    START_LINK,
    RENAME_PHONE,
    LINE_CHANNELS.move,
    LINE_CHANNELS.leave,
    USAGE_CHANNELS.clear,
    USAGE_CHANNELS.keepFor,
    USAGE_CHANNELS.setPrice,
    USAGE_CHANNELS.dropPrice,
  ])
    assert.equal(workOf(channel), pageWork);
  for (const channel of [
    CHANNELS.getJob,
    TWO_MODEL_CHANNELS.compareCvs,
    CHANNELS.chooseCvFiles,
    CHANNELS.sendHeldForm,
    LINE_CHANNELS.start,
    USAGE_CHANNELS.get,
  ])
    assert.equal(workOf(channel), undefined);
});
