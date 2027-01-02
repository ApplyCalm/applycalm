// What a phone gets of an application the agent fills no form for, or not yet. Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { noteDownload } from "@applycalm/core/downloads";
import { noteNoCv } from "@applycalm/core/fit";
import { forkApplication } from "@applycalm/core/forks";
import { readFromComputer, writeFromComputer } from "@applycalm/core/phone-link/messages";
import { approveTailoring } from "@applycalm/core/tailor";
import { moveApplication } from "@applycalm/core/tracking";
import { phoneJob } from "../../src/main/phone-job.ts";
import { PhoneNeeds } from "../../src/main/phone-needs.ts";
import type { JobView } from "../../src/shared/job.ts";
import { answerCard } from "../../../../packages/core/tests/site-card.ts";
import { approvedFill, JOB, ORCHARD } from "./approved-fill.ts";
import { inWorkspace } from "./job-run-setup.ts";
import { emailMade, routed } from "./made.ts";
import { NO_TAB, phoneViewOf, readOf, toldAt, viewOf } from "./phone-view.ts";

const ON_BOARD = { url: "https://board.example/jobs/12", evidence: "It is on the board alone." };
for (const [kind, step] of [
  ["board_only", undefined],
  ["board_form", "site"],
] as const)
  void test(`a phone hears the step ${String(step)} of an application by ${kind}`, () =>
    inWorkspace(async (workspace, folder) => {
      const { application } = await routed(workspace, folder, { kind, ...ON_BOARD });
      const job = await phoneJob(readOf(workspace), await viewOf(workspace, application), NO_TAB);
      assert.equal(job.step, step);
    }));

void test("a phone hears that a run found no CV", () =>
  inWorkspace(async (workspace, folder) => {
    const application = await approvedFill(workspace, folder, [ORCHARD]);
    await workspace(noteNoCv(application));
    const ended = async () =>
      (await phoneViewOf(workspace, await viewOf(workspace, application))).ended;
    assert.deepEqual(await ended(), { reason: "noCv" });
    await workspace(noteDownload(application, { file: "terms.pdf", kept: true }));
    assert.deepEqual(await ended(), { reason: "noCv" });
  }));

void test("a stop for want of a CV sends nobody to the computer, as a phone makes one too", () =>
  inWorkspace(async (workspace, folder) => {
    const application = await approvedFill(workspace, folder, [ORCHARD]);
    await workspace(noteNoCv(application));
    const { waits, onComputer } = await phoneViewOf(
      workspace,
      await viewOf(workspace, application),
    );
    assert.deepEqual([waits, onComputer], ["agent", undefined]);
  }));

void test("a phone goes back to the site once the person took back their yes to it", () =>
  inWorkspace(async (workspace, folder) => {
    const application = await approvedFill(workspace, folder, [ORCHARD]);
    const step = async (parts: Partial<JobView>) => {
      const view = await viewOf(workspace, application, parts);
      return (await phoneJob(readOf(workspace), view, NO_TAB)).step;
    };
    assert.deepEqual([await step({}), await step({ siteTaken: true })], ["form", "site"]);
  }));

void test("a phone hears that an email is ready on the computer, and of no step of a form", () =>
  inWorkspace(async (workspace, folder) => {
    const { application } = await emailMade(workspace, folder);
    const seen = async () => phoneViewOf(workspace, await viewOf(workspace, application));
    const ready = await seen();
    assert.deepEqual([ready.waits, ready.made, ready.onComputer], ["ready", "email", true]);
    assert.equal(ready.step, undefined);
    await workspace(moveApplication(application, "applied"));
    const sent = await seen();
    assert.deepEqual([sent.waits, sent.made, sent.step], [null, undefined, undefined]);
  }));

const NO_LINE = { line: () => Promise.resolve(undefined), tabLocked: () => false };

void test("the list says that an email stands ready, which only the computer sends", () =>
  inWorkspace(async (workspace, folder) => {
    const { application, run } = await emailMade(workspace, folder);
    const list = await new PhoneNeeds({ ...readOf(workspace), ...NO_LINE }).look();
    const named = { application: String(application), company: JOB.company, role: JOB.role };
    const since = await toldAt(workspace, application, "emailDraft");
    const ready = { kind: "ready", key: `made:${run}`, since, onComputer: true, made: "email" };
    assert.deepEqual(readFromComputer(writeFromComputer(list)), {
      type: "needsYou",
      waiting: [{ ...named, ...ready }],
    });
  }));

void test("a phone hears each step of a copy anew, up to the form it is asked for at the computer", () =>
  inWorkspace(async (workspace, folder) => {
    const first = await approvedFill(workspace, folder, [ORCHARD]);
    const copy = await workspace(forkApplication(folder, first));
    const seen = async (application: number) => {
      const view = await viewOf(workspace, application);
      const { step, waits, onComputer } = await phoneJob(readOf(workspace), view, NO_TAB);
      return [step, waits, onComputer];
    };
    assert.deepEqual(await seen(copy), ["site", "site", undefined]);
    const domain = new URL(ORCHARD).hostname;
    await workspace(answerCard(copy, { domain, confirmed: true }));
    assert.deepEqual(await seen(copy), ["cv", "cvChanges", undefined]);
    await workspace(approveTailoring(copy, [], "resume.pdf"));
    assert.deepEqual(await seen(copy), ["form", "agent", true]);
    assert.equal((await seen(first))[0], "form");
  }));
