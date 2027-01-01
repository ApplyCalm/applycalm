// The step after a turn that ended, which nothing started. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication } from "../src/applications.ts";
import { attentionOf } from "../src/attention.ts";
import { chooseCv, proposeCv } from "../src/fit.ts";
import { leaveLine } from "../src/leave-line.ts";
import { nextStep, waitsOrNext } from "../src/next-step.ts";
import { keepPostingAnswer } from "../src/postings.ts";
import { tabWithPerson } from "../src/resume.ts";
import { endRun, runsOf, startRun } from "../src/runs.ts";
import { setSettled } from "../src/settle.ts";
import { askForChanges } from "../src/tailor-ask.ts";
import { keepTailoring } from "../src/tailor.ts";
import { setSnoozed } from "../src/threads.ts";
import { moveApplication } from "../src/tracking.ts";
import { joinLine } from "../src/waiting-line.ts";
import { approved, atTime, inStore, iso, KESTREL, MINUTE, NOW } from "./filling.ts";
import { FIT, REASONS, recorded } from "./fit-job.ts";
import { readyFork, tailored } from "./family.ts";
import { inFolder } from "./folder.ts";

const next = (folder: string, application: number, at = NOW + 5 * MINUTE) =>
  atTime(folder, at, nextStep(application));

/** An application whose CV the person chose after its turn ended, so tailoring is due. */
async function chosen(folder: string) {
  const { application, runId, maps } = await recorded(folder);
  await atTime(folder, NOW, proposeCv(runId, { cv: maps, reasons: REASONS, fit: FIT }));
  await atTime(folder, NOW, endRun(runId, "ended"));
  assert.equal(await next(folder, application), undefined);
  await atTime(folder, NOW + MINUTE, chooseCv(application, maps, "en"));
  return { application, waits: { kind: "next", key: `next:${runId}` } };
}

void test("the step after the person's choice waits until its turn starts", () =>
  inFolder(async (folder) => {
    const { application, waits } = await chosen(folder);
    assert.deepEqual(await next(folder, application), waits);
    await atTime(folder, NOW + MINUTE, startRun(application, "codex"));
    assert.equal(await next(folder, application), undefined);
  }));

void test("the fill of an approved CV waits too", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const last = (await inStore(folder, runsOf(application))).at(-1);
    assert.ok(last);
    await inStore(folder, endRun(last.id, "ended"));
    const waits = { kind: "next", key: `next:${String(last.id)}` };
    assert.deepEqual(await next(folder, application), waits);
  }));

void test("a form whose page the person has waits for their Hand back, and says how they got it", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const last = (await inStore(folder, runsOf(application))).at(-1);
    assert.ok(last);
    await inStore(folder, endRun(last.id, "ended"));
    const waits = { kind: "form", key: `page:${String(last.id)}`, page: "taken" };
    // They took it after the turn, which the app alone knows.
    assert.deepEqual(await atTime(folder, NOW, nextStep(application, "taken")), waits);
    // A button the guard refused gave it to them, which they may not have seen.
    const given = { ...waits, page: "refused" };
    assert.deepEqual(await atTime(folder, NOW, nextStep(application, "refused")), given);
    const refused = await inStore(folder, startRun(application, "codex"));
    await inStore(folder, tabWithPerson(application));
    await inStore(folder, endRun(refused, "ended"));
    assert.deepEqual(await next(folder, application), { ...waits, key: `page:${refused}` });
    // A step that needs no page takes nothing from them.
    const { application: chooses, waits: step } = await chosen(folder);
    assert.deepEqual(await atTime(folder, NOW, nextStep(chooses, "refused")), step);
  }));

for (const [state, stopped] of [
  ["failed", true],
  ["failed", false],
  ["ended", true],
] as const)
  void test(`a turn that ${state} ${stopped ? "with a stop" : "without a note"} leaves no next step`, () =>
    inFolder(async (folder) => {
      const { application, waits } = await chosen(folder);
      assert.deepEqual(await next(folder, application), waits);
      const run = await atTime(folder, NOW + MINUTE, startRun(application, "codex"));
      await atTime(
        folder,
        NOW + MINUTE,
        endRun(run, state, stopped ? { kind: "ended", reason: "stopped" } : undefined),
      );
      assert.equal(await next(folder, application), undefined);
    }));

void test("a step in the line or of an application put aside waits on purpose", () =>
  inFolder(async (folder) => {
    const { application, waits } = await chosen(folder);
    await inStore(folder, joinLine(application, {}));
    assert.equal(await next(folder, application), undefined);
    await inStore(folder, leaveLine(application));
    await inStore(folder, setSnoozed(application, iso(NOW + 10 * MINUTE)));
    assert.equal(await next(folder, application), undefined);
    assert.deepEqual(await next(folder, application, NOW + 11 * MINUTE), waits);
    await inStore(folder, setSettled(application, true));
    assert.equal(await next(folder, application, NOW + 11 * MINUTE), undefined);
  }));

void test("what the person asked the next turn for waits on them no more while it stands in the line", () =>
  inFolder(async (folder) => {
    const asks = (application: number) => inStore(folder, waitsOrNext(application));
    const failed = await approved(folder);
    const run = await inStore(folder, startRun(failed, "codex"));
    await inStore(folder, endRun(run, "failed", { kind: "ended", reason: "stopped" }));
    assert.equal((await asks(failed))?.kind, "failed");
    await inStore(folder, joinLine(failed, {}));
    assert.equal(await asks(failed), undefined);
    await inStore(folder, leaveLine(failed));
    assert.equal((await asks(failed))?.kind, "failed");

    const { application } = await chosen(folder);
    const tailors = await atTime(folder, NOW, startRun(application, "codex"));
    const patches = [{ kind: "replace_summary" as const, text: "Draws maps.", cites: [1] }];
    await inStore(folder, keepTailoring(tailors, patches));
    await inStore(folder, endRun(tailors, "ended"));
    // A turn on something else leaves the changes to the person.
    await inStore(folder, joinLine(application, {}));
    assert.equal((await asks(application))?.kind, "cvChanges");
    const comments = [{ index: 0, line: "Draws maps.", text: "Shorter" }];
    await inStore(folder, askForChanges(application, { comments, dropped: [] }));
    assert.equal(await asks(application), undefined);
    await inStore(folder, leaveLine(application));
    assert.equal((await asks(application))?.kind, "cvChanges");
  }));

void test("a copy that stands in the line still tells that another one was sent", () =>
  inFolder(async (folder) => {
    const first = await tailored(folder);
    const made = await readyFork(folder, first);
    await inStore(folder, joinLine(first, {}));
    assert.equal(await inStore(folder, waitsOrNext(first)), undefined);
    await inStore(folder, moveApplication(made, "applied"));
    const held = await inStore(folder, attentionOf(first));
    assert.equal(held?.kind, "agent");
    assert.deepEqual(await inStore(folder, waitsOrNext(first)), held);
  }));

void test("no step waits before a first turn, once the job is closed or after the person applied", () =>
  inFolder(async (folder) => {
    const fresh = await inStore(folder, addApplication(KESTREL));
    assert.equal(await next(folder, fresh), undefined);
    const { application } = await chosen(folder);
    await inStore(folder, moveApplication(application, "applied"));
    assert.equal(await next(folder, application), undefined);
    const closed = await approved(folder);
    const last = (await inStore(folder, runsOf(closed))).at(-1);
    assert.ok(last);
    await inStore(folder, endRun(last.id, "ended"));
    assert.deepEqual(await next(folder, closed), { kind: "next", key: `next:${last.id}` });
    await inStore(folder, keepPostingAnswer(closed, "closed"));
    assert.equal(await next(folder, closed), undefined);
    assert.equal(await next(folder, 41), undefined);
  }));
