// The short view of an application that a phone gets, read from a real workspace. Made-up data
// only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { askApproval, endTurn } from "@applycalm/core/approvals";
import { listCvs } from "@applycalm/core/cvs";
import { keepOriginal, withOriginals } from "@applycalm/core/cv-originals";
import { PhoneJob } from "@applycalm/core/phone-link/job";
import { handOff } from "@applycalm/core/fill";
import { proposeCv } from "@applycalm/core/fit";
import { noteHeld, noteLetGo } from "@applycalm/core/held-forms";
import { keepMessage } from "@applycalm/core/messages";
import { askQuestion } from "@applycalm/core/questions";
import {
  addRunEvent,
  append,
  askSite,
  endRun,
  proposeRoute,
  runsOf,
  startRun,
  waitingAsk,
} from "@applycalm/core/runs";
import { askSiteSeen } from "@applycalm/core/portal";
import { tabWithPerson } from "@applycalm/core/resume";
import { noteMaybeSent } from "@applycalm/core/sent-forms";
import { approveTailoring, keepTailoring } from "@applycalm/core/tailor";
import { askForChanges } from "@applycalm/core/tailor-ask";
import { moveApplication } from "@applycalm/core/tracking";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { Schema } from "effect";
import { saveApproval, toApprove, withOwnFile } from "../../src/main/cv-approval.ts";
import { tailoredView } from "../../src/main/cv-approve.ts";
import { phoneJob } from "../../src/main/phone-job.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import type { JobView } from "../../src/shared/job.ts";
import { shared, waiting } from "./approval-setup.ts";
import { approvedFill, ORCHARD } from "./approved-fill.ts";
import { inWorkspace, setup } from "./job-run-setup.ts";
import { NO_TAB, readOf, viewOf } from "./phone-view.ts";

/** The phone's view, which its own schema takes as it is. `user` had the tab last. */
async function phoneViewOf(workspace: Workspace, view: JobView, user?: number, tab = {}) {
  const now = { ...NO_TAB, user, ...tab };
  const job = await phoneJob(readOf(workspace, now.persons), view, now);
  assert.deepEqual(Schema.decodeUnknownSync(PhoneJob)(JSON.parse(JSON.stringify(job))), job);
  return job;
}

const NOTHING = {
  questions: [],
  site: null,
  fit: null,
  cvChanges: null,
  forms: [],
  ended: null,
  cvSaved: false,
};

void test("a phone sees each question that waits, and nothing of the person's profile or record", () =>
  inWorkspace(async (workspace, folder) => {
    const application = await approvedFill(workspace, folder, [ORCHARD]);
    const fill = await workspace(startRun(application, "codex"));
    const question = "Where will you work?";
    const options = ["Leeds", "Remote"];
    await workspace(askQuestion(fill, { question, draft: "Leeds", options }));
    await workspace(endRun(fill, "ended"));
    const view = await viewOf(workspace, application);
    const { history, ...job } = await phoneViewOf(workspace, view);
    assert.deepEqual(job, {
      ...NOTHING,
      application: String(application),
      company: "Orchard Lane",
      role: "Support Engineer",
      waits: "question",
      busy: false,
      turn: null,
      retry: null,
      questions: [{ number: 1, question, draft: "Leeds", saveable: true, options }],
      cvSaved: true,
    });
    // Each step so far, about a site or a CV, and none of the person's own words.
    assert.deepEqual(
      history?.map(({ what, about }) => [what, about]),
      [
        ["foundApplyPage", undefined],
        ["siteConfirmed", new URL(ORCHARD).hostname],
        ["choseCv", "Support"],
        ["wroteCv", undefined],
        ["savedCv", undefined],
      ],
    );
    // Once the person moves it out of work, its question waits no more.
    await workspace(moveApplication(application, "applied"));
    const moved = await phoneViewOf(workspace, await viewOf(workspace, application));
    assert.deepEqual([moved.waits, moved.questions, moved.retry], [null, [], null]);
  }));

for (const [asks, waits] of [
  ["command", "approval"],
  ["questions", "question"],
] as const)
  void test(`a phone sees that the agent's own setup asks (${asks}), and that only the computer answers`, () =>
    inWorkspace(async (workspace, folder) => {
      const application = await approvedFill(workspace, folder, [ORCHARD]);
      const earlier = await workspace(startRun(application, "codex"));
      await workspace(askQuestion(earlier, { question: "Where will you work?" }));
      await workspace(endRun(earlier, "ended"));
      const run = await workspace(startRun(application, "codex"));
      await workspace(askApproval(run, { asks }));
      const open = await viewOf(workspace, application, { working: true, turnId: 7 });
      const ask = { kind: "command", command: "ls ~/Notes", cwd: "/stand-in", access: [] } as const;
      const view = { ...open, approvals: [{ run, number: 1, ask }] };
      const job = await phoneViewOf(workspace, view);
      assert.deepEqual(
        [job.waits, job.onComputer, job.busy, job.turn, job.retry],
        [waits, true, true, 7, null],
      );
      // A question about the form keeps its own card, which the phone still answers.
      assert.deepEqual(
        job.questions.map(({ question }) => question),
        ["Where will you work?"],
      );
      assert.doesNotMatch(JSON.stringify(job), /Notes|stand-in/u);
      // The turn is over, so its request asks nothing more, and the question is the phone's again.
      await workspace(endTurn(run, "ended", { kind: "ended", reason: "byPerson" }));
      const after = await phoneViewOf(workspace, await viewOf(workspace, application));
      assert.deepEqual([after.waits, after.onComputer], ["question", undefined]);
    }));

void test("a phone sees the employer's address that waits, and when the agent asked", () =>
  inWorkspace(async (workspace, folder) => {
    const { application } = await setup(workspace, folder, () => fakeHarness([]));
    const run = await workspace(startRun(application, "codex"));
    const route = { kind: "employer_site", url: ORCHARD, evidence: "Its careers page." } as const;
    await workspace(proposeRoute(run, route));
    const domain = new URL(ORCHARD).hostname;
    await workspace(askSite(run, domain));
    const waits = await workspace(waitingAsk(application));
    const job = await phoneViewOf(workspace, await viewOf(workspace, application));
    assert.equal(job.waits, "site");
    assert.deepEqual(job.site, { address: ORCHARD, domain, asked: waits?.ask.at });
  }));

void test("a phone sees that the site is a government portal, and an older phone that it is a board", () =>
  inWorkspace(async (workspace, folder) => {
    const { application } = await setup(workspace, folder, () => fakeHarness([]));
    const run = await workspace(startRun(application, "codex"));
    const route = { kind: "employer_site", url: ORCHARD, evidence: "The state's page." } as const;
    await workspace(proposeRoute(run, route));
    await workspace(askSiteSeen(run, new URL(ORCHARD).hostname, ["national_sign_in"]));
    const { site } = await phoneViewOf(workspace, await viewOf(workspace, application));
    assert.deepEqual([site?.portal, site?.board], [true, true]);
  }));

void test("a phone sees the CV the agent proposes with the person's others, and the job's language", () =>
  inWorkspace(async (workspace, folder) => {
    const before = await approvedFill(workspace, folder, [ORCHARD]);
    const [cv] = await workspace(listCvs);
    assert.ok(cv !== undefined);
    const { application } = await setup(workspace, folder, () => fakeHarness([]));
    const run = await workspace(startRun(application, "codex"));
    const description = "Orchard Lane answers the questions of its growers.";
    const read = { company: "Orchard Lane", role: "Support lead", description, language: "ar" };
    await workspace(recordJob(folder, application, read));
    await workspace(proposeRoute(run, { kind: "board_only", evidence: "Only on the board." }));
    const fit = { strengths: ["Five years of support"], gaps: ["No Arabic"] };
    await workspace(proposeCv(run, { cv: cv.id, reasons: ["It shows support"], fit }));
    const view = await viewOf(workspace, application);
    const job = await phoneViewOf(workspace, view);
    assert.equal(job.waits, "fit");
    assert.deepEqual(job.fit, {
      proposed: String(cv.id),
      reasons: ["It shows support"],
      ...fit,
      language: "ar",
      cvs: [{ id: String(cv.id), name: "Support", language: "en", title: "Support engineer" }],
    });
    // The person removed the CV since, so the phone names it as they knew it.
    const gone = view.cvs.map((one) => ({ ...one, removed: true as const }));
    const { fit: without } = await phoneViewOf(workspace, { ...view, cvs: gone });
    assert.deepEqual([without?.removed, without?.cvs], ["Support", []]);
    // The other application, whose CV is chosen, has no such card.
    assert.equal((await phoneViewOf(workspace, await viewOf(workspace, before))).fit, null);
  }));

void test("a phone sees the changes to approve, those the person turned off, and the approved CV", async () => {
  const { workspace, application, messages, role } = await waiting();
  // The changes waiting now are none, so the person asks for some.
  await workspace(askForChanges(application, { comments: [], dropped: [] }));
  const run = await workspace(startRun(application, "codex"));
  const text = "Measured distances across 12 cities";
  await workspace(
    keepTailoring(run, [{ kind: "rewrite_bullet", entry: role, bullet: 0, text, cites: [role] }]),
  );
  await workspace(endRun(run, "ended"));
  const seen = async () =>
    phoneViewOf(workspace, await viewOf(workspace, application, {}, messages));
  const first = await seen();
  assert.equal(first.waits, "cvChanges");
  const { revision, ...changes } = first.cvChanges ?? {};
  assert.match(revision ?? "", /^[a-f0-9]{64}$/);
  // The rest of the CV, with the person's name on it, stays on the computer.
  const change = { index: 0, kind: "rewritten", sources: ["Sample Geo · Cartographer"] };
  assert.deepEqual(changes, {
    language: "en",
    sections: [{ heading: "Sample Geo · Cartographer", lines: [{ text, was: shared, change }] }],
    off: [],
    proposal: 2,
    pictured: true,
  });
  const comment = { index: 0, line: text, text: "Shorter." };
  await workspace(askForChanges(application, { comments: [comment], dropped: [0] }));
  const asked = (await seen()).cvChanges;
  assert.deepEqual([asked?.off, asked?.asked, asked?.proposal], [[0], true, 2]);
  // The line of the CV a comment is on stays on the computer.
  assert.deepEqual(asked?.comments, [{ index: 0, text: "Shorter." }]);
  // The agent works on them, so nothing waits on the person, who may still approve the changes.
  const answers = await workspace(startRun(application, "codex"));
  const meanwhile = await seen();
  assert.deepEqual([meanwhile.waits, meanwhile.cvChanges?.asked], [null, true]);
  await workspace(endRun(answers, "ended", { kind: "ended", reason: "byPerson" }));
  assert.equal((await seen()).waits, "cvChanges");
  assert.equal(first.cvSaved, false);
  await workspace(approveTailoring(application, [], "resume.pdf"));
  const last = await seen();
  assert.deepEqual([last.cvChanges, last.cvSaved], [null, true]);
});

void test("a phone hears the person's own CV file by its name, before they approve it and after", async () => {
  const { workspace, folder, application, messages, cv } = await waiting();
  const files = { workspace, folder, messages, faces: () => Promise.resolve([]) };
  const seen = async () => {
    const events = (await workspace(runsOf(application))).flatMap((run) => run.events);
    const tailored = await tailoredView(files, application, events);
    return phoneViewOf(workspace, await viewOf(workspace, application, { tailored }));
  };
  assert.equal((await seen()).cvChanges?.original, undefined);
  const bytes = new TextEncoder().encode("%PDF-1.7 a made-up CV");
  const given = { name: "Rana Example.pdf", kind: "pdf", bytes, hasText: false } as const;
  await workspace(withOriginals(folder, keepOriginal(folder, cv, given)));
  const { cvChanges, ownSent } = await seen();
  assert.deepEqual(cvChanges?.original, { name: given.name, goes: true, hasText: false });
  assert.equal(ownSent, undefined);
  const reviewed = await workspace(toApprove(application, [], messages, cvChanges?.revision));
  const own = await withOwnFile(files, reviewed);
  await workspace(saveApproval(folder, messages, own, bytes));
  const last = await seen();
  assert.deepEqual([last.cvChanges, last.cvSaved, last.ownSent], [null, true, given.name]);
  // The form took no PDF, so it holds ApplyCalm's Word file of the same CV.
  const run = await workspace(startRun(application, "codex"));
  const at = new Date().toISOString();
  await workspace(append(run, [{ kind: "attached", field: "CV", file: "resume.docx", at }]));
  assert.equal((await seen()).ownSent, undefined);
});

void test("Stop names the turn at work, and Try again waits until it is over", () =>
  inWorkspace(async (workspace, folder) => {
    const { application } = await setup(workspace, folder, () => fakeHarness([]));
    const at = async (parts: Partial<JobView>) => {
      const job = await phoneViewOf(workspace, await viewOf(workspace, application, parts));
      return [job.busy, job.turn, job.retry];
    };
    assert.deepEqual(await at({ working: true, turnId: 7 }), [true, 7, null]);
    assert.deepEqual(await at({ goingOn: true }), [true, null, null]);
    assert.deepEqual(await at({}), [false, null, { searchModel: null }]);
  }));

void test("Try again is there for a turn that failed, and not while the page is the person's", () =>
  inWorkspace(async (workspace, folder) => {
    const application = await approvedFill(workspace, folder, [ORCHARD]);
    const fill = await workspace(startRun(application, "codex"));
    await workspace(
      endRun(fill, "failed", { kind: "ended", reason: "stopped", said: "Out of words" }),
    );
    const failed = await phoneViewOf(workspace, await viewOf(workspace, application));
    assert.deepEqual(
      [failed.waits, failed.ended, failed.retry],
      ["failed", { reason: "stopped", said: "Out of words" }, { searchModel: null }],
    );
    const next = await workspace(startRun(application, "codex"));
    await workspace(handOff(next, { reason: "login_required", message: "Sign in." }));
    await workspace(endRun(next, "ended"));
    const waits = await phoneViewOf(workspace, await viewOf(workspace, application));
    assert.deepEqual([waits.waits, waits.ended, waits.retry], ["form", null, null]);
  }));

void test("Try again is not there once the person took the tab, and is there after their Stop", () =>
  inWorkspace(async (workspace, folder) => {
    const application = await approvedFill(workspace, folder, [ORCHARD]);
    const seen = async () => phoneViewOf(workspace, await viewOf(workspace, application));
    const taken = await workspace(startRun(application, "codex"));
    await workspace(endRun(taken, "failed", { kind: "ended", reason: "tookControl" }));
    const view = await viewOf(workspace, application);
    // The fill is still due, so the turn a Try again starts would take the tab back.
    assert.deepEqual([view.fillDue, (await seen()).retry], [true, null]);
    // They handed it back, and stopped the turn once it was on the page.
    const stopped = await workspace(startRun(application, "codex"));
    await workspace(addRunEvent(stopped, { kind: "call", did: "readPage", came: "done" }));
    await workspace(endRun(stopped, "failed", { kind: "ended", reason: "byPerson" }));
    assert.deepEqual((await seen()).retry, { searchModel: null });
  }));

void test("a job named in words is tried again with the model the page would name, where one searches", () =>
  inWorkspace(async (workspace) => {
    const application = await workspace(
      addApplication({
        company: null,
        roleTitle: null,
        location: null,
        sourceUrl: null,
        status: "in_progress",
      }),
    );
    const view = await viewOf(workspace, application, { turnDue: true });
    const retryWith = async (agent: Partial<JobView["agent"]>) =>
      (await phoneViewOf(workspace, { ...view, agent: { ...view.agent, ...agent } })).retry;
    assert.deepEqual(await retryWith({}), { searchModel: null });
    const model = "claude/sonnet";
    assert.deepEqual(await retryWith({ cli: "claude", model }), { searchModel: model });
    // These work from a job link alone.
    assert.equal(await retryWith({ pi: true, model: "openai/gpt" }), null);
    assert.equal(await retryWith({ cli: "grok", model: "grok/build" }), null);
  }));

void test("a phone sees the forms that wait for Send it, with the tab of each", () =>
  inWorkspace(async (workspace, folder) => {
    const application = await approvedFill(workspace, folder, [ORCHARD]);
    await workspace(endRun(await workspace(startRun(application, "codex")), "ended"));
    const site = "apply.orchard-lane.example";
    for (const form of ["open", "waits", "gone", "noTab"])
      await workspace(noteHeld(application, { form, site }));
    const parts = { heldOpen: ["open", "noTab"], heldWaiting: ["waits"] };
    const tabs = new Map([
      ["open", 3],
      ["waits", 4],
      ["gone", 3],
    ]);
    const seen = async () =>
      (
        await phoneViewOf(workspace, await viewOf(workspace, application, parts), undefined, {
          tabOf: (form: string) => tabs.get(form),
        })
      ).forms;
    const waits = { form: "waits", site, tab: 4, ready: false };
    assert.deepEqual(await seen(), [{ form: "open", site, tab: 3, ready: true }, waits]);
    // Send it let it go, and the site has not answered yet.
    await workspace(noteLetGo(application, "open"));
    assert.deepEqual(await seen(), [{ form: "open", site, tab: 3, ready: false }, waits]);
  }));

const READY = { reason: "ready_to_submit", message: "Read the form and press Submit." } as const;
const STOPPED = { kind: "ended", reason: "byPerson" } as const;

void test("Try again is not there while a form waits for Send it, also after the person's Stop", () =>
  inWorkspace(async (workspace, folder) => {
    const application = await approvedFill(workspace, folder, [ORCHARD]);
    const fill = await workspace(startRun(application, "codex"));
    await workspace(endRun(fill, "ended", STOPPED));
    const seen = async (parts: Partial<JobView>) =>
      (await phoneViewOf(workspace, await viewOf(workspace, application, parts))).retry;
    assert.deepEqual(await seen({}), { searchModel: null });
    assert.equal(await seen({ heldOpen: ["a"] }), null);
    assert.equal(await seen({ heldWaiting: ["a"] }), null);
  }));

void test("Try again is not there once the guard refused a button and the agent ended with no handoff", () =>
  inWorkspace(async (workspace, folder) => {
    const application = await approvedFill(workspace, folder, [ORCHARD]);
    const fill = await workspace(startRun(application, "codex"));
    await workspace(tabWithPerson(application));
    await workspace(endRun(fill, "ended"));
    const view = await viewOf(workspace, application);
    const { retry, waits } = await phoneViewOf(workspace, view);
    // The page is the person's, who hands it back there.
    assert.deepEqual([view.fillDue, retry, waits], [true, null, "form"]);
  }));

void test("a next step that nothing started waits on the person beside its Continue, as in the list", () =>
  inWorkspace(async (workspace, folder) => {
    const application = await approvedFill(workspace, folder, [ORCHARD]);
    await workspace(endRun(await workspace(startRun(application, "codex")), "ended"));
    const view = await viewOf(workspace, application);
    const { retry, waits, ended } = await phoneViewOf(workspace, view);
    assert.deepEqual([retry, waits, ended], [{ searchModel: null }, "next", null]);
    // They took its tab at the computer since.
    const taken = await phoneViewOf(workspace, view, undefined, { persons: () => true });
    assert.deepEqual([taken.retry, taken.waits], [null, "form"]);
  }));

void test("Try again is not there for a form handed over as ready, also after a message", () =>
  inWorkspace(async (workspace, folder) => {
    const application = await approvedFill(workspace, folder, [ORCHARD]);
    const fill = await workspace(startRun(application, "codex"));
    await workspace(handOff(fill, READY));
    await workspace(endRun(fill, "ended"));
    await workspace(keepMessage(application, "Is the phone number right?"));
    const view = await viewOf(workspace, application);
    assert.deepEqual([view.fillDue, (await phoneViewOf(workspace, view)).retry], [true, null]);
  }));

void test("Try again takes the tab from no other application whose form the person has", () =>
  inWorkspace(async (workspace, folder) => {
    const application = await approvedFill(workspace, folder, [ORCHARD]);
    const failed = await workspace(startRun(application, "codex"));
    await workspace(endRun(failed, "failed", { kind: "ended", reason: "stopped" }));
    const { application: other } = await setup(workspace, folder, () => fakeHarness([]));
    const seen = async () =>
      (await phoneViewOf(workspace, await viewOf(workspace, application), other)).retry;
    const run = await workspace(startRun(other, "codex"));
    await workspace(handOff(run, READY));
    await workspace(endRun(run, "ended"));
    assert.equal(await seen(), null);
    // Another application whose turn failed has nothing in the tab that waits on the person.
    const next = await workspace(startRun(other, "codex"));
    await workspace(addRunEvent(next, { kind: "call", did: "readPage", came: "done" }));
    await workspace(endRun(next, "failed", { kind: "ended", reason: "stopped" }));
    assert.deepEqual(await seen(), { searchModel: null });
  }));

void test("Try again is not there while any form is held or the person has the tab with no run", () =>
  inWorkspace(async (workspace, folder) => {
    const application = await approvedFill(workspace, folder, [ORCHARD]);
    const failed = await workspace(startRun(application, "codex"));
    await workspace(endRun(failed, "failed", { kind: "ended", reason: "stopped" }));
    const view = await viewOf(workspace, application);
    const seen = async (tab = {}) => (await phoneViewOf(workspace, view, application, tab)).retry;
    assert.deepEqual(await seen(), { searchModel: null });
    assert.equal(await seen({ formHeld: true }), null);
    assert.equal(await seen({ persons: () => true }), null);
  }));

void test("a phone hears of a form the person sent whose site did not say it arrived, until it is applied", () =>
  inWorkspace(async (workspace, folder) => {
    const application = await approvedFill(workspace, folder, [ORCHARD]);
    const seen = async () => {
      const job = await phoneViewOf(workspace, await viewOf(workspace, application));
      return [job.waits, job.maybeSent];
    };
    const fill = await workspace(startRun(application, "codex"));
    await workspace(handOff(fill, { reason: "captcha_or_verification", message: "A code." }));
    await workspace(endRun(fill, "ended"));
    assert.deepEqual(await seen(), ["form", undefined]);
    await workspace(noteMaybeSent(application, "jobs.example"));
    assert.deepEqual(await seen(), ["form", { site: "jobs.example" }]);
    // They handed the page back, and the agent filled the form again.
    const again = await workspace(startRun(application, "codex"));
    await workspace(handOff(again, READY));
    await workspace(endRun(again, "ended"));
    assert.deepEqual(await seen(), ["ready", undefined]);
    await workspace(noteMaybeSent(application, "jobs.example"));
    await workspace(moveApplication(application, "applied"));
    assert.deepEqual(await seen(), [null, undefined]);
  }));
