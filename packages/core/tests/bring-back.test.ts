// "Bring this CV back" (T3_FEATURES row 42): the first application gets the fork's tailored CV as
// changes its person reads and switches on or off, and can give up again. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  bringBack,
  bringBackOf,
  BringBackRefused,
  keepOwnCv,
  NothingBrought,
} from "../src/bring-back.ts";
import { deletedIn, deleteApplication } from "../src/delete.ts";
import { statusOf } from "../src/applications.ts";
import { chooseCv, dueTurn } from "../src/fit.ts";
import { chooseAnother } from "../src/forks.ts";
import { limitWaitOf, waitForReset } from "../src/limit-waits.ts";
import { keepPostingAnswer } from "../src/postings.ts";
import { endRun, runsOf, startRun } from "../src/runs.ts";
import { keepFilled } from "../src/fill.ts";
import { keepTailoring, tailoringOf, waitingTailoring } from "../src/tailor.ts";
import { askForChanges } from "../src/tailor-ask.ts";
import { moveApplication } from "../src/tracking.ts";
import { joinLine } from "../src/waiting-line.ts";
import { failure } from "./filling.ts";
import {
  anotherCv,
  approve,
  atTime,
  CHANGES,
  fork,
  inStore,
  kinds,
  MINUTE,
  NOW,
  readyFork,
  tailored,
  yes,
} from "./family.ts";
import { inFolder } from "./folder.ts";

const LATER = NOW + 2 * MINUTE;

/** A first application and its fork, whose person had it tailored anew from another CV. */
async function pair(folder: string) {
  const id = await tailored(folder);
  const studio = await anotherCv(folder);
  const made = await fork(folder, id);
  await yes(folder, made);
  await atTime(folder, NOW, chooseAnother(made));
  await atTime(folder, NOW, chooseCv(made, studio, "de"));
  const run = await atTime(folder, NOW, startRun(made, "codex"));
  await atTime(folder, NOW, keepTailoring(run, CHANGES));
  await atTime(folder, NOW, endRun(run, "ended"));
  return { id, studio, made };
}

void test("the fork's CV and its changes wait on the person in the application it came from", () =>
  inFolder(async (folder) => {
    const { id, studio, made } = await pair(folder);
    assert.equal(await atTime(folder, LATER, bringBack(made)), id);
    const waiting = await inStore(folder, waitingTailoring(id));
    assert.deepEqual([waiting?.cv, waiting?.patches], [studio, CHANGES]);
    assert.equal((await inStore(folder, tailoringOf(id))).cv, studio);
    assert.equal(await inStore(folder, statusOf(id)), "needs_you");
    // Nothing is sent or filled with it before the person approves it there.
    assert.equal(await inStore(folder, dueTurn(id)), "none");
    await approve(folder, id, [0]);
    assert.equal(await inStore(folder, dueTurn(id)), "fill");
    // The fork keeps its own.
    assert.deepEqual((await inStore(folder, waitingTailoring(made)))?.patches, CHANGES);
  }));

void test("a CV approved in the fork goes back with the changes its person kept", () =>
  inFolder(async (folder) => {
    const { id, made } = await pair(folder);
    await approve(folder, made, [0]);
    await atTime(folder, LATER, bringBack(made));
    assert.deepEqual((await inStore(folder, waitingTailoring(id)))?.patches, [CHANGES[0]]);
  }));

void test("the person can keep the CV they had, and nothing of the other stays", () =>
  inFolder(async (folder) => {
    const { id, made } = await pair(folder);
    const before = await inStore(folder, runsOf(id));
    const { cv } = await inStore(folder, tailoringOf(id));
    await atTime(folder, LATER, bringBack(made));
    // Brought twice, the second takes the first one's place.
    await atTime(folder, LATER + MINUTE, bringBack(made));
    await atTime(folder, LATER + MINUTE, keepOwnCv(id));
    assert.deepEqual(await inStore(folder, runsOf(id)), before);
    assert.equal((await inStore(folder, tailoringOf(id))).cv, cv);
    assert.equal(await inStore(folder, statusOf(id)), "in_progress");
    assert.equal(await inStore(folder, dueTurn(id)), "fill");
    assert.ok((await failure(folder, keepOwnCv(id))) instanceof NothingBrought);
  }));

void test("a CV brought back ends the wait for a usage limit's reset, which giving it up leaves over", () =>
  inFolder(async (folder) => {
    const { id, made } = await pair(folder);
    const run = await atTime(folder, NOW, startRun(id, "codex"));
    const resetsAt = new Date(LATER + 60 * MINUTE).toISOString();
    await atTime(
      folder,
      NOW,
      endRun(run, "failed", { kind: "ended", reason: "usageLimit", resetsAt }),
    );
    assert.equal(await atTime(folder, NOW, waitForReset(id, run)), true);
    await atTime(folder, LATER, bringBack(made));
    assert.equal(await inStore(folder, limitWaitOf(id)), undefined);
    await atTime(folder, LATER, keepOwnCv(id));
    // Nothing works on it, so it must not say that it is at work.
    assert.equal(await inStore(folder, statusOf(id)), "needs_you");
    assert.equal(await inStore(folder, dueTurn(id)), "fill");
  }));

void test("once the person commented on the CV brought back or approved it, it is theirs", () =>
  inFolder(async (folder) => {
    const { id, made } = await pair(folder);
    await atTime(folder, LATER, bringBack(made));
    const comments = [{ index: 0, line: "Draws maps", text: "Say which maps." }];
    await atTime(folder, LATER, askForChanges(id, { comments, dropped: [] }));
    assert.ok((await failure(folder, keepOwnCv(id))) instanceof NothingBrought);
    assert.equal(await inStore(folder, dueTurn(id)), "tailor");
  }));

const REFUSALS: readonly [
  string,
  string,
  (folder: string, ids: { id: number; made: number }) => Promise<unknown>,
][] = [
  ["was sent", "sent", (folder, { id }) => atTime(folder, NOW, moveApplication(id, "applied"))],
  [
    "is archived",
    "archived",
    (folder, { id }) => atTime(folder, NOW, moveApplication(id, "archived")),
  ],
  [
    "has a closed posting",
    "closed",
    (folder, { id }) => atTime(folder, NOW, keepPostingAnswer(id, "closed")),
  ],
  ["has a turn at work", "working", (folder, { id }) => atTime(folder, NOW, startRun(id, "codex"))],
  ["waits in the line", "working", (folder, { id }) => atTime(folder, NOW, joinLine(id, {}))],
  [
    "has its form begun with its own CV",
    "form",
    async (folder, { id }) => {
      const run = await atTime(folder, NOW, startRun(id, "codex"));
      await atTime(folder, NOW, keepFilled(run, { field: "Name", groups: [], value: "Rana" }));
      await atTime(folder, NOW, endRun(run, "ended"));
    },
  ],
];
for (const [what, reason, make] of REFUSALS)
  void test(`no CV goes back to an application that ${what}`, () =>
    inFolder(async (folder) => {
      const ids = await pair(folder);
      await make(folder, ids);
      assert.equal((await inStore(folder, bringBackOf(ids.made)))?.refused, reason);
      const before = await kinds(folder, ids.id);
      const refused = await failure(folder, bringBack(ids.made));
      assert.ok(refused instanceof BringBackRefused);
      assert.equal(refused.reason, reason);
      assert.deepEqual(await kinds(folder, ids.id), before);
    }));

void test("only a fork with changes has a CV to bring back, to one that is there", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const made = await readyFork(folder, id);
    assert.equal(await inStore(folder, bringBackOf(id)), undefined);
    assert.equal((await inStore(folder, bringBackOf(made)))?.origin.id, id);
    await atTime(folder, NOW, deleteApplication(folder, id, deletedIn(folder, id)));
    assert.equal(await inStore(folder, bringBackOf(made)), undefined);
    assert.ok((await failure(folder, bringBack(made))) instanceof BringBackRefused);
  }));
