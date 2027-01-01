// "Tailor with two models" (T3_FEATURES row 36): one press has two models tailor one CV, in the
// application and in a fork of it, and the person compares the two. Made-up data only.
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "node:test";
import { agentChoiceOf } from "../src/agent-choices.ts";
import { listApplications, statusOf } from "../src/applications.ts";
import { bringBack } from "../src/bring-back.ts";
import { CvNotFound } from "../src/cvs.ts";
import { deletedIn, deleteApplication } from "../src/delete.ts";
import { dueTurn } from "../src/fit.ts";
import { forkHold } from "../src/fork-hold.ts";
import { AskChanged, confirmedHosts } from "../src/runs.ts";
import { noteMaybeSent } from "../src/sent-forms.ts";
import { tailoringOf } from "../src/tailor.ts";
import { moveApplication } from "../src/tracking.ts";
import { NotForTwo, tailorWithTwo, type TwoModels, twoModelsFor } from "../src/two-models.ts";
import { approve, atTime, fork, HOST, inStore, ON_SITE, tailored } from "./family.ts";
import { BOARD, failure } from "./filling.ts";
import { inFolder } from "./folder.ts";
import {
  carded,
  compared,
  FIRST,
  LATER,
  ONE,
  SECOND,
  SITE,
  start,
  tailors,
  TWO,
  versions,
} from "./two-cards.ts";

void test("one press has both models tailor the CV, and the site is confirmed for the fork too", () =>
  inFolder(async (folder) => {
    const { application, support, given } = await carded(folder);
    assert.deepEqual(await inStore(folder, twoModelsFor(application)), { site: SITE });
    const made = await start(folder, application, given);
    for (const id of [application, made]) {
      assert.equal(await inStore(folder, dueTurn(id)), "tailor");
      assert.equal((await inStore(folder, tailoringOf(id))).cv, support);
      assert.equal(await inStore(folder, statusOf(id)), "in_progress");
      assert.deepEqual(await inStore(folder, confirmedHosts(id)), [HOST]);
    }
    assert.deepEqual(await inStore(folder, agentChoiceOf(application)), FIRST);
    assert.deepEqual(await inStore(folder, agentChoiceOf(made)), SECOND);
    // It is a second application still, so its form stays closed until its person asks for it.
    assert.equal((await inStore(folder, forkHold(made)))?.form, true);
    assert.equal(await inStore(folder, twoModelsFor(application)), undefined);
  }));

void test("an application with no form has two versions too, and no site to confirm", () =>
  inFolder(async (folder) => {
    const { application, given } = await carded(folder, BOARD);
    assert.deepEqual(await inStore(folder, twoModelsFor(application)), { site: null });
    const made = await start(folder, application, given);
    assert.equal(await inStore(folder, dueTurn(made)), "tailor");
  }));

void test("a press that no longer fits keeps nothing: another site, another CV or a second press", () =>
  inFolder(async (folder) => {
    const { application, given } = await carded(folder);
    const files = () => new Set(readdirSync(folder, { recursive: true, encoding: "utf8" }));
    const before = files();
    const refused = async (change: Partial<TwoModels>) =>
      failure(folder, tailorWithTwo(folder, application, { ...given, ...change }));
    const elsewhere = { address: "https://apply.other.example/jobs/7", board: false };
    assert.ok((await refused({ site: elsewhere })) instanceof AskChanged);
    // The yes is for one form, and another form on the same host is not the one the person read.
    const beside = { address: `https://${HOST}/another-form`, board: false };
    assert.ok((await refused({ site: beside })) instanceof AskChanged);
    assert.ok((await refused({ site: { ...SITE, board: true } })) instanceof AskChanged);
    assert.ok((await refused({ site: null })) instanceof AskChanged);
    assert.ok((await refused({ cv: 999 })) instanceof CvNotFound);
    assert.equal((await inStore(folder, listApplications)).length, 1);
    assert.deepEqual(files(), before);
    assert.equal(await inStore(folder, agentChoiceOf(application)), undefined);
    assert.equal(await inStore(folder, dueTurn(application)), "none");
    await start(folder, application, given);
    assert.ok((await refused({})) instanceof NotForTwo);
  }));

for (const [now, change] of [
  ["applied", (id: number) => moveApplication(id, "applied")],
  ["archived", (id: number) => moveApplication(id, "archived")],
  ["sent by hand, as it may have been", (id: number) => noteMaybeSent(id, HOST)],
] as const)
  void test(`an application that is ${now} takes no two models, also from a dialog open since before`, () =>
    inFolder(async (folder) => {
      const { application, given } = await carded(folder);
      await atTime(folder, LATER, change(application));
      const before = await inStore(folder, statusOf(application));
      assert.equal(await inStore(folder, twoModelsFor(application)), undefined);
      const why = await failure(folder, tailorWithTwo(folder, application, given));
      assert.ok(why instanceof NotForTwo);
      assert.equal((await inStore(folder, listApplications)).length, 1);
      assert.equal(await inStore(folder, agentChoiceOf(application)), undefined);
      assert.equal(await inStore(folder, statusOf(application)), before);
    }));

void test("a job board's own form is told as one, and the press confirms it as one", () =>
  inFolder(async (folder) => {
    const { application, given } = await carded(folder, { ...ON_SITE, kind: "board_form" });
    const site = { ...SITE, board: true };
    assert.deepEqual(await inStore(folder, twoModelsFor(application)), { site });
    assert.ok(
      (await failure(
        folder,
        tailorWithTwo(folder, application, { ...given, site: SITE }),
      )) instanceof AskChanged,
    );
    const made = await start(folder, application, { ...given, site });
    assert.deepEqual(await inStore(folder, confirmedHosts(made)), [HOST]);
  }));

void test("a form that moved since its person said yes has no yes to pass on", () =>
  inFolder(async (folder) => {
    const moved = { ...ON_SITE, url: `https://${HOST}/another-form` };
    const { application, given } = await carded(folder, ON_SITE, { moved });
    assert.equal(await inStore(folder, twoModelsFor(application)), undefined);
    const site = { address: moved.url, board: false };
    for (const press of [given, { ...given, site }]) {
      const why = await failure(folder, tailorWithTwo(folder, application, press));
      assert.ok(why instanceof NotForTwo);
    }
    assert.equal((await inStore(folder, listApplications)).length, 1);
  }));

void test("a portal the person fills by hand is confirmed for no one, and one that is none like any site", () =>
  inFolder(async (folder) => {
    const { application, given } = await carded(folder, ON_SITE, { portal: "by hand" });
    assert.deepEqual(await inStore(folder, twoModelsFor(application)), { site: null });
    assert.ok(
      (await failure(folder, tailorWithTwo(folder, application, given))) instanceof AskChanged,
    );
    const made = await start(folder, application, { ...given, site: null });
    assert.deepEqual(await inStore(folder, confirmedHosts(made)), []);
  }));

void test("a site that turned out to be no portal is told and confirmed like any other", () =>
  inFolder(async (folder) => {
    const { application, given } = await carded(folder, ON_SITE, { portal: "none" });
    assert.deepEqual(await inStore(folder, twoModelsFor(application)), { site: SITE });
    const made = await start(folder, application, given);
    assert.deepEqual(await inStore(folder, confirmedHosts(made)), [HOST]);
  }));

void test("an application that has a fork already gets no third one from this", () =>
  inFolder(async (folder) => {
    const { application, given } = await carded(folder);
    await fork(folder, application);
    assert.equal(await inStore(folder, twoModelsFor(application)), undefined);
    const again = await failure(folder, tailorWithTwo(folder, application, given));
    assert.ok(again instanceof NotForTwo);
    assert.equal((await inStore(folder, listApplications)).length, 2);
  }));

void test("both applications compare the same two versions, the first one's first", () =>
  inFolder(async (folder) => {
    const { application, made } = await compared(folder);
    const both = [
      [application, ONE, "gpt-5.4"],
      [made, TWO, "opus"],
    ];
    assert.deepEqual(await versions(folder, application), both);
    assert.deepEqual(await versions(folder, made), both);
    // A version its person approved shows with the changes they kept.
    await approve(folder, application, []);
    assert.deepEqual((await versions(folder, made))?.[0], [application, [], "gpt-5.4"]);
  }));

void test("a version its model has not made is due", () =>
  inFolder(async (folder) => {
    const { application, given } = await carded(folder);
    const made = await start(folder, application, given);
    assert.deepEqual(await versions(folder, made), [
      [application, "due"],
      [made, "due"],
    ]);
    await tailors(folder, application, "gpt-5.4", ONE);
    assert.deepEqual((await versions(folder, application))?.[1], [made, "due"]);
  }));

void test("bringing back the fork's version ends the comparison", () =>
  inFolder(async (folder) => {
    const { application, made } = await compared(folder);
    await atTime(folder, LATER, bringBack(made));
    assert.equal(await versions(folder, application), undefined);
    assert.equal(await versions(folder, made), undefined);
  }));

void test("deleting a fork removes its version from a visible comparison", () =>
  inFolder(async (folder) => {
    const { application, made } = await compared(folder);
    assert.deepEqual((await versions(folder, application))?.[1], [made, TWO, "opus"]);
    await atTime(folder, LATER, deleteApplication(folder, made, deletedIn(folder, made)));
    assert.equal(await versions(folder, application), undefined);
  }));

for (const status of ["applied", "archived"] as const)
  void test(`an application that is ${status} is not compared`, () =>
    inFolder(async (folder) => {
      const { application, made } = await compared(folder);
      await atTime(folder, LATER, moveApplication(application, status));
      assert.equal(await versions(folder, made), undefined);
    }));

void test("a plain fork whose CV is still the first one's has nothing to compare", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const made = await fork(folder, id);
    assert.equal(await versions(folder, id), undefined);
    assert.equal(await versions(folder, made), undefined);
  }));
