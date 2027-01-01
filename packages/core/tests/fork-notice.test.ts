// The notice of a fork (T3_FEATURES row 42): what of the others it tells, for how long, and what an
// answer to it covers. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { applicationLanguage, recordJob, statusOf } from "../src/applications.ts";
import { deletedIn, deleteApplication } from "../src/delete.ts";
import { chooseCv, dueTurn, recordedJob } from "../src/fit.ts";
import { forkHold } from "../src/fork-hold.ts";
import { chooseAnother, goOnPast, HoldChanged, listKin } from "../src/forks.ts";
import { noteHeld, noteHeldEnded, noteLetGo, noteNotApplication } from "../src/held-forms.ts";
import { askSite, endRun, proposeRoute, runsOf, startRun, waitingAsk } from "../src/runs.ts";
import { noteMaybeSent } from "../src/sent-forms.ts";
import { keepTailoring } from "../src/tailor.ts";
import { moveApplication } from "../src/tracking.ts";
import { failure } from "./filling.ts";
import {
  anotherCv,
  approve,
  atTime,
  CHANGES,
  fork,
  holdKey,
  HOST,
  inStore,
  NOW,
  ON_SITE,
  readyFork,
  tailored,
  yes,
} from "./family.ts";
import { inFolder } from "./folder.ts";
import { answerCard } from "./site-card.ts";

const remove = (folder: string, id: number) =>
  atTime(folder, NOW, deleteApplication(folder, id, deletedIn(folder, id)));
const told = async (folder: string, id: number) =>
  (await inStore(folder, forkHold(id)))?.sent ?? [];
const goesOn = async (folder: string, id: number) =>
  atTime(folder, NOW, goOnPast(id, await holdKey(folder, id)));

/** An application whose Send it let the forms `forms` go, and its copy. */
async function letGo(folder: string, forms: readonly string[]) {
  const id = await tailored(folder);
  const made = await fork(folder, id);
  for (const form of forms) {
    await atTime(folder, NOW, noteHeld(id, { form, site: HOST }));
    await atTime(folder, NOW, noteLetGo(id, form));
  }
  assert.deepEqual(await told(folder, made), [{ id, state: "maybe" }]);
  return { id, made };
}

void test("a new fork tells of a sent one that was deleted, whoever knew of it before", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const sent = await fork(folder, id);
    await atTime(folder, NOW, moveApplication(sent, "applied"));
    await remove(folder, sent);
    const gone = [{ id: null, state: "sent" as const }];
    assert.deepEqual(await told(folder, await fork(folder, id)), gone);
    // Their yes to go on with one application covers that one alone.
    await goesOn(folder, id);
    assert.deepEqual(await told(folder, id), []);
    assert.deepEqual(await told(folder, await fork(folder, id)), gone);
  }));

void test("a sent one the person knew of tells nothing new once it is deleted, but another does", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const [first, second] = [await fork(folder, id), await fork(folder, id)];
    await atTime(folder, NOW, noteMaybeSent(first, HOST));
    await goesOn(folder, id);
    await remove(folder, first);
    assert.deepEqual(await told(folder, id), []);
    await atTime(folder, NOW, moveApplication(second, "applied"));
    await remove(folder, second);
    assert.deepEqual(await told(folder, id), [{ id: null, state: "sent" }]);
  }));

void test("a form on its way counts as sent until its site says that it did not go", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const made = await fork(folder, id);
    await atTime(folder, NOW, noteHeld(id, { form: "a", site: HOST }));
    assert.deepEqual(await told(folder, made), []);
    await atTime(folder, NOW, noteLetGo(id, "a"));
    assert.deepEqual(await told(folder, made), [{ id, state: "maybe" }]);
    await atTime(folder, NOW, noteHeldEnded(id, { form: "a", sent: false }));
    assert.deepEqual(await told(folder, made), []);
  }));

void test("a form that left counts from its site's answer on, before a line says what came of it", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const made = await fork(folder, id);
    await atTime(folder, NOW, noteHeld(id, { form: "a", site: HOST }));
    await atTime(folder, NOW, noteLetGo(id, "a"));
    await atTime(folder, NOW, noteHeldEnded(id, { form: "a", sent: true }));
    const end = (await inStore(folder, runsOf(id))).at(-1)?.events.at(-1);
    assert.deepEqual(end, {
      kind: "heldEnded",
      form: "a",
      sent: true,
      at: new Date(NOW).toISOString(),
    });
    assert.deepEqual(await told(folder, made), [{ id, state: "maybe" }]);
  }));

void test("a form whose site gave no answer counts, though no line ever asks about it", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const made = await fork(folder, id);
    await atTime(folder, NOW, noteHeld(id, { form: "a", site: HOST }));
    await atTime(folder, NOW, noteLetGo(id, "a"));
    await atTime(folder, NOW, noteHeldEnded(id, { form: "a", sent: false, noAnswer: true }));
    const end = (await inStore(folder, runsOf(id))).at(-1)?.events.at(-1);
    assert.deepEqual(end, {
      kind: "heldEnded",
      form: "a",
      sent: false,
      noAnswer: true,
      at: new Date(NOW).toISOString(),
    });
    assert.deepEqual(await told(folder, made), [{ id, state: "maybe" }]);
  }));

void test("a form Send it let go before the application was archived counts", () =>
  inFolder(async (folder) => {
    const { id, made } = await letGo(folder, ["a"]);
    await atTime(folder, NOW, moveApplication(id, "archived"));
    assert.deepEqual(await told(folder, made), [{ id, state: "maybe" }]);
  }));

void test("a form the person sent in the page counts when its answer comes after the archive", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const made = await fork(folder, id);
    await atTime(folder, NOW, moveApplication(id, "archived"));
    assert.deepEqual(await told(folder, made), []);
    await atTime(folder, NOW, noteMaybeSent(id, HOST));
    assert.deepEqual(await told(folder, made), [{ id, state: "maybe" }]);
    assert.equal(await inStore(folder, statusOf(id)), "archived");
  }));

void test("a form that was not the application counts no more, and one beside it still does", () =>
  inFolder(async (folder) => {
    const { id, made } = await letGo(folder, ["a", "b"]);
    await atTime(folder, NOW, noteNotApplication(id, ["a"]));
    assert.deepEqual(await told(folder, made), [{ id, state: "maybe" }]);
    await atTime(folder, NOW, noteNotApplication(id, ["b"]));
    assert.deepEqual(await told(folder, made), []);
    // The end of the form can be written after what the app made of it.
    await atTime(folder, NOW, noteHeldEnded(id, { form: "b", sent: true }));
    assert.deepEqual(await told(folder, made), []);
  }));

void test("an application moved back from Applied counts no more, until its next form leaves", () =>
  inFolder(async (folder) => {
    const { id, made } = await letGo(folder, ["a"]);
    await atTime(folder, NOW, moveApplication(id, "applied"));
    assert.deepEqual(await told(folder, made), [{ id, state: "sent" }]);
    await atTime(folder, NOW, moveApplication(id, "in_progress"));
    assert.deepEqual(await told(folder, made), []);
    await atTime(folder, NOW, noteHeld(id, { form: "b", site: HOST }));
    await atTime(folder, NOW, noteLetGo(id, "b"));
    assert.deepEqual(await told(folder, made), [{ id, state: "maybe" }]);
  }));

void test("a move between statuses at work says nothing of a form on its way", () =>
  inFolder(async (folder) => {
    const { id, made } = await letGo(folder, ["a"]);
    await atTime(folder, NOW, moveApplication(id, "ready"));
    await atTime(folder, NOW, moveApplication(id, "in_progress"));
    assert.deepEqual(await told(folder, made), [{ id, state: "maybe" }]);
  }));

void test("a yes to words that did not offer the form asks for none once they do", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const made = await fork(folder, id);
    await yes(folder, made);
    await atTime(folder, NOW, moveApplication(id, "applied"));
    const read = await holdKey(folder, made);
    // The CV is approved while the press is on its way, which turns the button into the form's.
    await approve(folder, made, [0]);
    assert.ok((await failure(folder, goOnPast(made, read))) instanceof HoldChanged);
    assert.equal(await inStore(folder, dueTurn(made)), "none");
    assert.equal(await goesOn(folder, made), true);
    assert.equal(await inStore(folder, dueTurn(made)), "fill");
  }));

/** The agent looks again for the site of `made`, after the person said it is not the one. */
async function lookedAgain(folder: string, made: number) {
  await atTime(folder, NOW, answerCard(made, { domain: HOST, confirmed: false }));
  const again = await atTime(folder, NOW, startRun(made, "codex"));
  await atTime(folder, NOW, proposeRoute(again, ON_SITE));
  return again;
}

void test("a look for the site that ended before it asked stays due, and no form is offered", () =>
  inFolder(async (folder) => {
    const made = await fork(folder, await tailored(folder));
    await atTime(folder, NOW, endRun(await lookedAgain(folder, made), "ended"));
    assert.equal(await inStore(folder, dueTurn(made)), "job");
    await approve(folder, made, [0]);
    assert.equal(await inStore(folder, dueTurn(made)), "job");
    assert.equal(await goesOn(folder, made), false);
    assert.equal((await inStore(folder, forkHold(made)))?.form, true);
    const next = await atTime(folder, NOW, startRun(made, "codex"));
    await atTime(folder, NOW, askSite(next, HOST));
    await atTime(folder, NOW, endRun(next, "ended"));
    assert.notEqual(await inStore(folder, waitingAsk(made)), undefined);
  }));

void test("the form starts when the CV was approved before the site was found anew", () =>
  inFolder(async (folder) => {
    const made = await fork(folder, await tailored(folder));
    await approve(folder, made, [0]);
    const again = await lookedAgain(folder, made);
    await atTime(folder, NOW, askSite(again, HOST));
    await atTime(folder, NOW, endRun(again, "ended"));
    await yes(folder, made);
    assert.equal(await goesOn(folder, made), true);
    assert.equal(await inStore(folder, dueTurn(made)), "fill");
  }));

void test("the look for another site keeps the language the person chose", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const studio = await anotherCv(folder);
    const made = await fork(folder, id);
    await yes(folder, made);
    await atTime(folder, NOW, chooseAnother(made));
    await atTime(folder, NOW, chooseCv(made, studio, "de"));
    const run = await atTime(folder, NOW, startRun(made, "codex"));
    await atTime(folder, NOW, keepTailoring(run, CHANGES));
    await atTime(folder, NOW, endRun(run, "ended"));
    const job = await inStore(folder, recordedJob(folder, made));
    await atTime(folder, NOW, recordJob(folder, made, { ...job, language: "en" }));
    assert.equal(await inStore(folder, applicationLanguage(made)), "de");
    assert.equal((await inStore(folder, recordedJob(folder, made))).language, "de");
  }));

void test("a fork stays marked as one after the application it came from is deleted", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const made = await readyFork(folder, id);
    const marked = async () => (await inStore(folder, listKin)).get(made)?.fork;
    assert.equal(await marked(), 1);
    assert.equal((await inStore(folder, listKin)).get(id)?.fork, 0);
    await remove(folder, id);
    assert.equal(await marked(), 1);
  }));
