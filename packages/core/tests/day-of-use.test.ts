// What a day of use came to, as the app's own tables tell it. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { addApplication } from "../src/applications.ts";
import { useBetween } from "../src/day-of-use.ts";
import { deletedIn, deleteApplication } from "../src/delete.ts";
import { agreeTo, declineHelper } from "../src/helper-asks.ts";
import { endHelperRun, startHelperRun, stopHelperRun } from "../src/helpers.ts";
import { pairPhone, removePhone } from "../src/paired-devices.ts";
import { addLook, beginRead } from "../src/job-looks.ts";
import { beginSearch } from "../src/look-pages.ts";
import type { RunEndReason } from "../src/run-events.ts";
import { endRun, startRun } from "../src/runs.ts";
import { moveApplication } from "../src/tracking.ts";
import { fork, tailored } from "./family.ts";
import { atTime, inStore, iso, KESTREL, MINUTE, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

const DAY = 24 * 60 * MINUTE;
const at = (folder: string) => inStore(folder, useBetween(iso(NOW), iso(NOW + DAY)));
const NONE = {
  applications: { started: 0, sent: 0 },
  searches: 0,
  tools: [],
  turns: { done: 0, stopped: 0, failed: { limit: 0, signedOut: 0, other: 0 } },
  phone: false,
};

/** A turn of an application on `harness` that ends a minute later, for `reason` where it has one. */
const turn = async (folder: string, minute: number, of: Turn) => {
  const { application, harness = "codex", reason } = of;
  const run = await atTime(folder, NOW + minute * MINUTE, startRun(application, harness));
  const note = reason === undefined ? undefined : ({ kind: "ended", reason } as const);
  const end = note === undefined ? endRun(run, "ended") : endRun(run, "failed", note);
  await atTime(folder, NOW + (minute + 1) * MINUTE, end);
};
interface Turn {
  readonly application: number;
  readonly harness?: string;
  readonly reason?: RunEndReason;
}

void test("a day in which nothing happened is all zeros", () =>
  inFolder(async (folder) => assert.deepEqual(await at(folder), NONE)));

void test("applications count on the day they were started, and on the day they were sent", () =>
  inFolder(async (folder) => {
    const before = await atTime(folder, NOW - MINUTE, addApplication(KESTREL));
    await atTime(folder, NOW, addApplication(KESTREL));
    const gone = await atTime(folder, NOW + MINUTE, addApplication(KESTREL));
    await atTime(folder, NOW + DAY, addApplication(KESTREL));
    await atTime(folder, NOW + MINUTE, moveApplication(before, "applied"));
    await inStore(folder, deleteApplication(folder, gone, deletedIn(folder, gone)));
    assert.deepEqual((await at(folder)).applications, { started: 1, sent: 1 });
  }));

void test("real turns that ended in their starting millisecond still count", () =>
  inFolder(async (folder) => {
    const id = await atTime(folder, NOW, addApplication(KESTREL));
    const failed = await atTime(folder, NOW, startRun(id, "codex"));
    await atTime(folder, NOW, endRun(failed, "failed"));
    const done = await atTime(folder, NOW, startRun(id, "pi"));
    await atTime(folder, NOW, endRun(done, "ended"));
    const { turns, tools } = await at(folder);
    assert.deepEqual(turns, { done: 1, stopped: 0, failed: { limit: 0, signedOut: 0, other: 1 } });
    assert.deepEqual(tools.toSorted(), ["codex", "pi"]);
  }));

void test("correcting a later status to Applied counts no second send", () =>
  inFolder(async (folder) => {
    const id = await atTime(folder, NOW - DAY, addApplication(KESTREL));
    await atTime(folder, NOW - MINUTE, moveApplication(id, "applied"));
    await atTime(folder, NOW, moveApplication(id, "interview"));
    await atTime(folder, NOW + MINUTE, moveApplication(id, "applied"));
    assert.equal((await at(folder)).applications.sent, 0);
  }));

void test("a turn counts by how it ended, on the day it ended", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW - DAY, addApplication(KESTREL));
    const ended: readonly RunEndReason[] = [
      "postingClosed",
      "byPerson",
      "tookControl",
      "otherApplication",
    ];
    const failed: readonly RunEndReason[] = ["usageLimit", "cliSignedOut", "codexError", "stopped"];
    await turn(folder, 0, { application });
    for (const [index, reason] of ended.entries()) {
      await turn(folder, 2 + index * 2, { application, reason });
      const { turns } = await at(folder);
      assert.deepEqual([turns.done, turns.stopped], [2, index]);
    }
    for (const [index, reason] of failed.entries()) {
      await turn(folder, 10 + index * 2, { application, reason });
      const { turns } = await at(folder);
      assert.deepEqual(turns.failed, {
        limit: 1,
        signedOut: index === 0 ? 0 : 1,
        other: Math.max(0, index - 1),
      });
    }
    // One that began the day before and one that still works.
    await turn(folder, -1, { application });
    await atTime(folder, NOW + 60 * MINUTE, startRun(application, "codex"));
    const { turns } = await at(folder);
    assert.deepEqual(turns, { done: 3, stopped: 3, failed: { limit: 1, signedOut: 1, other: 2 } });
  }));

void test("each tool that worked counts once, and a helper's turn is part of its agent's", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(KESTREL));
    await turn(folder, 0, { application, harness: "pi" });
    await turn(folder, 2, { application, harness: "pi" });
    const parent = await atTime(folder, NOW + 4 * MINUTE, startRun(application, "codex"));
    const helping = startHelperRun(parent, { harness: "claude" });
    const { id: helper } = await atTime(folder, NOW + 5 * MINUTE, helping);
    await atTime(folder, NOW + 6 * MINUTE, endHelperRun(helper, "Read."));
    await atTime(folder, NOW + 7 * MINUTE, endRun(parent, "ended"));
    const { tools, turns } = await at(folder);
    assert.deepEqual([tools.toSorted(), turns.done], [["claude", "codex", "pi"], 3]);
  }));

void test("a helper's tool counts only where the person let it start", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(KESTREL));
    const parent = await atTime(folder, NOW, startRun(application, "codex"));
    const asks = async (harness: string) => {
      const asking = startHelperRun(parent, { harness, asks: harness });
      return (await atTime(folder, NOW + MINUTE, asking)).id;
    };
    const [yes, no, unanswered] = [await asks("claude"), await asks("grok"), await asks("kiro")];
    await atTime(folder, NOW + 2 * MINUTE, agreeTo(application, yes));
    await atTime(folder, NOW + 2 * MINUTE, declineHelper(application, no));
    await atTime(folder, NOW + 3 * MINUTE, endHelperRun(yes, "Read."));
    await atTime(folder, NOW + 3 * MINUTE, stopHelperRun(unanswered, "stopped"));
    await atTime(folder, NOW + 4 * MINUTE, endRun(parent, "ended"));
    assert.deepEqual((await at(folder)).tools.toSorted(), ["claude", "codex"]);
  }));

void test("a copy of an application starts one, and brings no turn with it", () =>
  inFolder(async (folder) => {
    const application = await tailored(folder);
    const before = await at(folder);
    await fork(folder, application);
    const after = await at(folder);
    assert.equal(after.applications.started, before.applications.started + 1);
    assert.deepEqual(after.turns, before.turns);
  }));

void test("each saved search that ran then counts once, over the web or on one page", () =>
  inFolder(async (folder) => {
    const page = { address: "https://jobs.example.com/list", title: "Jobs", profile: "work" };
    const looks = (name: string) => inStore(folder, addLook(name, ["Remote"]));
    const [web, one, before] = [await looks("Web"), await looks("Page"), await looks("Before")];
    await looks("Never ran");
    await atTime(folder, NOW, beginSearch(web));
    await atTime(folder, NOW + MINUTE, beginRead(web, page));
    await atTime(folder, NOW + MINUTE, beginRead(one, page));
    await atTime(folder, NOW - MINUTE, beginRead(before, page));
    assert.equal((await at(folder)).searches, 2);
  }));

void test("a phone counts while one is paired", () =>
  inFolder(async (folder) => {
    const phone = { name: "Rana's phone", publicKey: new Uint8Array(32).fill(7) };
    const id = await atTime(folder, NOW, pairPhone(phone));
    assert.equal((await at(folder)).phone, true);
    await atTime(folder, NOW, Effect.asVoid(removePhone(id)));
    assert.equal((await at(folder)).phone, false);
  }));
