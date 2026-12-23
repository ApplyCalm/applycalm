// The card for a frame of another site inside the form's page, which the agent's act asks for
// (ARCHITECTURE §4.5).
import assert from "node:assert/strict";
import { test } from "node:test";
import { handBack, handOff, refusedSite } from "../src/fill.ts";
import { dueByAnswers, dueTurn } from "../src/fit.ts";
import { askFrame, FrameNotAsked } from "../src/frame-ask.ts";
import { answerQuestion, askQuestion, lastRunAsked, pauseQuestions } from "../src/questions.ts";
import {
  confirmedHosts,
  confirmedSite,
  employerRoute,
  endRun,
  SiteAskOpen,
  startRun,
} from "../src/runs.ts";
import {
  approved,
  atTime,
  failure,
  HOST,
  inStore,
  iso,
  lastEvents,
  MINUTE,
  NOW,
  ON_SITE,
  status,
} from "./filling.ts";
import { inFolder } from "./folder.ts";
import { answerCard } from "./site-card.ts";

const FRAME = "https://forms.kestrel-hiring.example/embed/frontend-maps";
const FRAMED = "forms.kestrel-hiring.example";
const LATER = NOW + MINUTE;

/** A filling run whose agent met a frame of another site. */
async function met(folder: string) {
  const application = await approved(folder);
  const run = await atTime(folder, NOW, startRun(application, "codex"));
  await atTime(folder, LATER, askFrame(run, `${FRAME}#start`));
  return { application, run };
}

void test("a frame of another site asks the person, and a yes adds it beside the form's own site", () =>
  inFolder(async (folder) => {
    const { application, run } = await met(folder);
    const asked = { kind: "site", address: FRAME, domain: FRAMED, framed: true, at: iso(LATER) };
    assert.deepEqual(await lastEvents(folder, application, 1), [asked]);
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
    assert.equal(await inStore(folder, dueTurn(application)), "none");
    assert.equal(await inStore(folder, dueByAnswers(application)), "none");
    assert.ok((await failure(folder, askFrame(run, FRAME))) instanceof SiteAskOpen);
    await atTime(folder, LATER, endRun(run, "ended"));
    await atTime(folder, LATER, answerCard(application, { domain: FRAMED, confirmed: true }));
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
    assert.equal(await inStore(folder, dueByAnswers(application)), "fill");
    assert.equal(await inStore(folder, lastRunAsked(application)), true);
    // The form stays the page the person confirmed first, which holds the frame.
    assert.deepEqual(await inStore(folder, confirmedSite(application)), {
      form: ON_SITE.url,
      sites: [ON_SITE.url, FRAME],
    });
    assert.deepEqual((await inStore(folder, employerRoute(application))).sites, [ON_SITE.url]);
  }));

void test("a no to a frame keeps the route and the form's site, and the frame is not asked again", () =>
  inFolder(async (folder) => {
    const { application, run } = await met(folder);
    await atTime(folder, LATER, answerCard(application, { domain: FRAMED, confirmed: false }));
    assert.deepEqual(await inStore(folder, confirmedHosts(application)), [HOST]);
    assert.deepEqual(await inStore(folder, confirmedSite(application)), {
      form: ON_SITE.url,
      sites: [ON_SITE.url],
    });
    assert.equal(await inStore(folder, refusedSite(application)), undefined);
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
    assert.ok((await failure(folder, askFrame(run, FRAME))) instanceof FrameNotAsked);
    // Another page of the site the form is on was asked about before, so no card asks again.
    const own = askFrame(run, `https://${HOST}/kestrel-maps/other`);
    assert.ok((await failure(folder, own)) instanceof FrameNotAsked);
  }));

void test("an answer to a frame's card waits on for a question and for the person's Hand back", () =>
  inFolder(async (folder) => {
    const { application, run } = await met(folder);
    await atTime(folder, LATER, askQuestion(run, { question: "Notice?", draft: "One month" }));
    await atTime(folder, LATER, answerCard(application, { domain: FRAMED, confirmed: true }));
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
    const given = { number: 1, text: "One month", save: false };
    await atTime(folder, LATER, answerQuestion(application, given));
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
  }));

const READY = { reason: "ready_to_submit" as const, message: "The rest is filled." };

void test("a form handed over as ready waits for the frame's card, and a yes fills the frame", () =>
  inFolder(async (folder) => {
    const { application, run } = await met(folder);
    await atTime(folder, LATER, handOff(run, READY));
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
    await atTime(folder, LATER, answerCard(application, { domain: FRAMED, confirmed: true }));
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
    assert.equal(await inStore(folder, dueByAnswers(application)), "fill");
  }));

void test("a yes before the same turn hands the form over as ready still fills the frame", () =>
  inFolder(async (folder) => {
    const { application, run } = await met(folder);
    await atTime(folder, LATER, answerCard(application, { domain: FRAMED, confirmed: true }));
    await atTime(folder, LATER, handOff(run, READY));
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
    await atTime(folder, LATER, endRun(run, "ended"));
    assert.equal(await inStore(folder, dueByAnswers(application)), "fill");
    // The next turn may fill the frame, so its handoff stands.
    const next = await atTime(folder, LATER, startRun(application, "codex"));
    await atTime(folder, LATER, handOff(next, READY));
    assert.deepEqual(await status(folder), [{ status: "ready" }]);
    assert.equal(await inStore(folder, dueByAnswers(application)), "none");
  }));

void test("a no to the frame's card leaves a form handed over as ready to the person", () =>
  inFolder(async (folder) => {
    const { application, run } = await met(folder);
    await atTime(folder, LATER, handOff(run, READY));
    await atTime(folder, LATER, answerCard(application, { domain: FRAMED, confirmed: false }));
    assert.deepEqual(await status(folder), [{ status: "ready" }]);
    assert.equal(await inStore(folder, dueTurn(application)), "none");
  }));

void test("a no after a takeover of a form handed over as ready leaves it ready", () =>
  inFolder(async (folder) => {
    const { application, run } = await met(folder);
    await atTime(folder, LATER, handOff(run, READY));
    await atTime(folder, LATER, endRun(run, "ended"));
    await inStore(folder, pauseQuestions(application, run));
    await atTime(folder, LATER, answerCard(application, { domain: FRAMED, confirmed: false }));
    assert.deepEqual(await status(folder), [{ status: "ready" }]);
    assert.equal(await inStore(folder, dueTurn(application)), "none");
  }));

void test("a card asked after an earlier turn's ready form goes on with the fill at any answer", () =>
  inFolder(async (folder) => {
    for (const confirmed of [true, false]) {
      const application = await approved(folder);
      const first = await atTime(folder, NOW, startRun(application, "codex"));
      await atTime(folder, NOW, handOff(first, READY));
      await atTime(folder, NOW, endRun(first, "ended"));
      const next = await atTime(folder, LATER, startRun(application, "codex"));
      await atTime(folder, LATER, askFrame(next, FRAME));
      await atTime(folder, LATER, endRun(next, "ended"));
      await atTime(folder, LATER, answerCard(application, { domain: FRAMED, confirmed }));
      assert.equal(await inStore(folder, dueByAnswers(application)), "fill");
    }
  }));

void test("a late takeover after the frame's card leaves its answer for Hand back", () =>
  inFolder(async (folder) => {
    const { application, run } = await met(folder);
    await atTime(folder, LATER, endRun(run, "ended"));
    await inStore(folder, pauseQuestions(application, run));
    await atTime(folder, LATER, answerCard(application, { domain: FRAMED, confirmed: true }));
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
    assert.equal(await inStore(folder, lastRunAsked(application)), false);
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
    await inStore(folder, handBack(application));
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
  }));

void test("a question answered while the frame's card waits leaves the application waiting", () =>
  inFolder(async (folder) => {
    const { application, run } = await met(folder);
    await atTime(folder, LATER, askQuestion(run, { question: "Notice?", draft: "One month" }));
    const given = { number: 1, text: "One month", save: false };
    await atTime(folder, LATER, answerQuestion(application, given));
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
  }));

void test("a frame's long address is kept to its page", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const run = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, LATER, askFrame(run, `${FRAME}?token=${"a".repeat(2000)}`));
    const asked = { kind: "site", address: FRAME, domain: FRAMED, framed: true, at: iso(LATER) };
    assert.deepEqual(await lastEvents(folder, application, 1), [asked]);
  }));

void test("a host written with its final dot is the host itself, so it is asked about once", () =>
  inFolder(async (folder) => {
    const { application, run } = await met(folder);
    await atTime(folder, LATER, answerCard(application, { domain: FRAMED, confirmed: false }));
    for (const host of [HOST, FRAMED])
      assert.ok(
        (await failure(folder, askFrame(run, `https://${host}./other`))) instanceof FrameNotAsked,
      );
    await atTime(folder, LATER, askFrame(run, "https://another.example./form"));
    const card = { address: "https://another.example/form", domain: "another.example" };
    const asked = { kind: "site", ...card, framed: true, at: iso(LATER) };
    assert.deepEqual(await lastEvents(folder, application, 1), [asked]);
  }));
