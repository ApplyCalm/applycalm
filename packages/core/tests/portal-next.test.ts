// What an answer on a site card leads to where a government portal is about: a job board named as
// one gets its own card, and a portal met while a frame's card waited gets its card after that one.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { listApplications } from "../src/applications.ts";
import { type Attention, attentionOf } from "../src/attention.ts";
import { noteDownload } from "../src/downloads.ts";
import { handOff, waitsForHandBack } from "../src/fill.ts";
import { dueTurn, proposeCv, SiteNotConfirmed } from "../src/fit.ts";
import { askFrame } from "../src/frame-ask.ts";
import { preparePack } from "../src/pack.ts";
import { askSiteSeen, handOffPortal, keepSiteAnswer } from "../src/portal.ts";
import { answerQuestion, askQuestion, waitingQuestions } from "../src/questions.ts";
import { leftToPerson } from "../src/resume.ts";
import {
  addRunEvent,
  changeStatus,
  confirmedHosts,
  confirmedSite,
  employerRoute,
  endRun,
  proposeRoute,
  runsOf,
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
import { FIT, recorded } from "./fit-job.ts";
import { inFolder } from "./folder.ts";
import { answerCard } from "./site-card.ts";

// Made-up data only (AGENTS.md, rule 8).
const BOARD = "board.example";
const LISTED = `https://${BOARD}/jobs/4821`;
const ON_BOARD = { kind: "board_form" as const, url: LISTED, evidence: "The board takes it." };
const SIGN_IN = "Sign in with your national account, then hand the tab back.";
const FRAME = "https://forms.kestrel-hiring.example/embed/frontend-maps";
const FRAMED = "forms.kestrel-hiring.example";
const LATER = NOW + MINUTE;

/** What `application` waits on the person for. */
const waitsOf = (folder: string, application: number): Promise<Attention | undefined> =>
  inStore(folder, attentionOf(application));
const routeOf = async (folder: string) =>
  (await inStore(folder, listApplications)).map(({ route }) => route);

/** A job board's form the agent took for a portal, before the person answers. */
async function taken(folder: string) {
  const { application, runId } = await recorded(folder, false);
  await atTime(folder, NOW, proposeRoute(runId, ON_BOARD));
  await atTime(folder, NOW, askSiteSeen(runId, BOARD, ["national_sign_in"]));
  return { application, runId };
}

const answer = (application: number, confirmed: boolean, domain = BOARD) =>
  answerCard(application, { domain, confirmed });

void test("a job board that is no portal gets the board's own card, and nothing goes on before a yes", () =>
  inFolder(async (folder) => {
    const { application } = await taken(folder);
    const card = { kind: "site", address: LISTED, domain: BOARD, board: true };
    const portal = { ...card, portal: true, onBoard: true, at: iso(NOW) };
    assert.deepEqual(await lastEvents(folder, application, 1), [portal]);
    await atTime(folder, LATER, answer(application, true));
    assert.deepEqual(await lastEvents(folder, application, 1), [{ ...card, at: iso(LATER) }]);
    assert.deepEqual(await routeOf(folder), ["board_form"]);
    assert.deepEqual(await inStore(folder, confirmedHosts(application)), []);
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
    assert.equal(await inStore(folder, dueTurn(application)), "none");
    assert.equal((await waitsOf(folder, application))?.otherSite, true);
  }));

void test("a yes on that card fills the board's form, which is never the employer's own site", () =>
  inFolder(async (folder) => {
    const { application } = await taken(folder);
    await atTime(folder, LATER, answer(application, true));
    await atTime(folder, LATER + MINUTE, answer(application, true));
    assert.deepEqual(await routeOf(folder), ["board_form"]);
    const site = await inStore(folder, confirmedSite(application));
    assert.deepEqual(site, { form: LISTED, sites: [LISTED] });
    assert.deepEqual((await inStore(folder, employerRoute(application))).sites, []);
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
    assert.equal(await inStore(folder, dueTurn(application)), "fit");
  }));

void test("a yes that a site is no portal allows no job board's form on it, and the board's own card does", () =>
  inFolder(async (folder) => {
    const { application, runId, maps } = await recorded(folder, false);
    const proposal = { cv: maps, reasons: ["It asks for maps."], fit: FIT };
    await atTime(folder, NOW, proposeRoute(runId, { ...ON_BOARD, kind: "employer_site" }));
    await atTime(folder, NOW, askSiteSeen(runId, BOARD, ["national_sign_in"]));
    await atTime(folder, LATER, answer(application, true));
    // Later the agent says that the same page is a job board's.
    await atTime(folder, LATER, proposeRoute(runId, ON_BOARD));
    assert.ok((await failure(folder, proposeCv(runId, proposal))) instanceof SiteNotConfirmed);
    await atTime(folder, LATER, askSiteSeen(runId, BOARD, []));
    await atTime(folder, LATER, answer(application, true));
    await atTime(folder, LATER, proposeCv(runId, proposal));
  }));

void test("a board asks again after a later yes to an employer's site on its host, so the work goes on", () =>
  inFolder(async (folder) => {
    const { application, runId } = await recorded(folder, false);
    await atTime(folder, NOW, proposeRoute(runId, ON_BOARD));
    await atTime(folder, NOW, askSiteSeen(runId, BOARD, []));
    await atTime(folder, NOW, answer(application, true));
    await atTime(folder, NOW, proposeRoute(runId, { ...ON_BOARD, kind: "employer_site" }));
    await atTime(folder, NOW, askSiteSeen(runId, BOARD, []));
    await atTime(folder, NOW, answer(application, true));
    await atTime(folder, LATER, proposeRoute(runId, ON_BOARD));
    await atTime(folder, LATER, askSiteSeen(runId, BOARD, ["national_sign_in"]));
    await atTime(folder, LATER, answer(application, true));
    assert.equal((await waitsOf(folder, application))?.otherSite, true);
    await atTime(folder, LATER + MINUTE, answer(application, true));
    assert.equal(await inStore(folder, dueTurn(application)), "fit");
  }));

void test("a pack is no longer ready once the person says the site is no portal, and its form waits", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    await met(folder, application);
    await atTime(folder, LATER, answer(application, false, HOST));
    const run = await atTime(folder, LATER, startRun(application, "codex"));
    await atTime(folder, LATER, preparePack(folder, run, { answers: [], note: "Attach it." }));
    await atTime(folder, LATER, endRun(run, "ended"));
    assert.equal((await waitsOf(folder, application))?.kind, "ready");
    await change(folder, application, true, LATER + MINUTE);
    // The fill is due and may start at once, so nothing waits on them yet.
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
    assert.equal(await waitsOf(folder, application), undefined);
    await inStore(folder, changeStatus(application, "needs_you"));
    assert.equal((await waitsOf(folder, application))?.kind, "form");
    await change(folder, application, false, LATER + 2 * MINUTE);
    assert.equal((await waitsOf(folder, application))?.kind, "ready");
  }));

// How the last turn before the correction ended with no pack of its own.
const NO_PACK = [
  ["was stopped", (run: number) => endRun(run, "ended", { kind: "ended", reason: "byPerson" })],
  [
    "answered in words",
    (run: number) =>
      addRunEvent(run, { kind: "agent", text: "I used your answer about notice." }).pipe(
        Effect.andThen(endRun(run, "ended")),
      ),
  ],
] as const;
for (const [how, end] of NO_PACK)
  void test(`a form waits once a portal is none and no turn may start, also after a turn that ${how}`, () =>
    inFolder(async (folder) => {
      const application = await approved(folder);
      await met(folder, application);
      await atTime(folder, LATER, answer(application, false, HOST));
      const run = await atTime(folder, LATER, startRun(application, "codex"));
      await atTime(folder, LATER, end(run));
      await change(folder, application, true, LATER + MINUTE);
      assert.equal(await waitsOf(folder, application), undefined);
      await inStore(folder, changeStatus(application, "needs_you"));
      assert.equal((await waitsOf(folder, application))?.kind, "form");
      // So does it once the page they filled gives a file.
      await inStore(folder, noteDownload(application, { file: "receipt.pdf", kept: true }));
      assert.equal((await waitsOf(folder, application))?.kind, "form");
      // A turn that went on and failed says so.
      const next = await atTime(folder, LATER + MINUTE, startRun(application, "codex"));
      const failed = { kind: "ended", reason: "codexError" } as const;
      await atTime(folder, LATER + MINUTE, endRun(next, "ended", failed));
      assert.equal((await waitsOf(folder, application))?.kind, "failed");
    }));

void test("the tab of a portal filled by hand stays the person's until a later turn uses it", () =>
  inFolder(async (folder) => {
    const { application, runId } = await taken(folder);
    const theirs = () => inStore(folder, leftToPerson(application));
    await atTime(folder, NOW, endRun(runId, "ended"));
    assert.equal(await theirs(), false);
    await atTime(folder, LATER, answer(application, false));
    assert.equal(await theirs(), true);
    // The word they change it to starts no turn by itself, so they can still be in the tab.
    await change(folder, application, true, LATER + MINUTE);
    await atTime(folder, LATER + 2 * MINUTE, answer(application, true));
    assert.equal(await theirs(), true);
    const run = await atTime(folder, LATER + 3 * MINUTE, startRun(application, "codex"));
    await inStore(folder, addRunEvent(run, { kind: "call", did: "readPage", came: "done" }));
    await atTime(folder, LATER + 3 * MINUTE, endRun(run, "ended"));
    assert.equal(await theirs(), false);
  }));

void test("a no on that card leaves the board to the person", () =>
  inFolder(async (folder) => {
    const { application } = await taken(folder);
    await atTime(folder, LATER, answer(application, true));
    await atTime(folder, LATER + MINUTE, answer(application, false));
    assert.deepEqual(await routeOf(folder), ["board_only"]);
    assert.deepEqual(await inStore(folder, confirmedHosts(application)), []);
    assert.equal(await inStore(folder, dueTurn(application)), "fit");
  }));

/** The approved application's form on a job board, whose card the person said yes to when `allowed`. */
async function onBoard(folder: string, allowed: boolean) {
  const application = await approved(folder);
  const run = await atTime(folder, NOW, startRun(application, "codex"));
  const route = { kind: "board_form" as const, url: ON_SITE.url, evidence: "The board takes it." };
  await atTime(folder, NOW, proposeRoute(run, route));
  if (allowed) {
    await atTime(folder, NOW, askSiteSeen(run, HOST, []));
    await atTime(folder, NOW, answer(application, true, HOST));
  }
  await atTime(folder, NOW, endRun(run, "ended"));
  return application;
}

/** A fill of `application` that hands its form over as a portal's. */
async function met(folder: string, application: number) {
  const run = await atTime(folder, NOW, startRun(application, "codex"));
  await atTime(folder, LATER, handOffPortal(run, SIGN_IN));
  await atTime(folder, LATER, endRun(run, "ended"));
}

void test("a board the person allowed before asks nothing more, and stays a board's form", () =>
  inFolder(async (folder) => {
    const application = await onBoard(folder, true);
    await met(folder, application);
    await atTime(folder, LATER, answer(application, true, HOST));
    const at = iso(LATER);
    const said = [{ kind: "siteAnswer", confirmed: true, at }];
    assert.deepEqual(await lastEvents(folder, application, 1), said);
    assert.deepEqual(await routeOf(folder), ["board_form"]);
    assert.deepEqual(await inStore(folder, confirmedHosts(application)), [HOST]);
    assert.equal(await inStore(folder, waitsForHandBack(application)), true);
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
  }));

void test("a yes on the board's card after a portal's sign-in still waits for the person's Hand back", () =>
  inFolder(async (folder) => {
    const application = await onBoard(folder, false);
    await met(folder, application);
    await atTime(folder, LATER, answer(application, true, HOST));
    await atTime(folder, LATER + MINUTE, answer(application, true, HOST));
    assert.equal(await inStore(folder, waitsForHandBack(application)), true);
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
  }));

void test("a no on the board's card after the pack was made leaves that pack ready", () =>
  inFolder(async (folder) => {
    const application = await onBoard(folder, false);
    await met(folder, application);
    await atTime(folder, LATER, answer(application, false, HOST));
    const run = await atTime(folder, LATER, startRun(application, "codex"));
    await atTime(folder, LATER, preparePack(folder, run, { answers: [], note: "Attach it." }));
    await atTime(folder, LATER, endRun(run, "ended"));
    await change(folder, application, true, LATER + MINUTE);
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
    assert.equal(await inStore(folder, dueTurn(application)), "none");
    await atTime(folder, LATER + 2 * MINUTE, answer(application, false, HOST));
    assert.deepEqual(await routeOf(folder), ["board_only"]);
    assert.equal(await inStore(folder, dueTurn(application)), "none");
    assert.deepEqual(await status(folder), [{ status: "ready" }]);
    const waits = await waitsOf(folder, application);
    assert.deepEqual([waits?.kind, waits?.made], ["ready", "pack"]);
  }));

void test("a portal met while a frame's card waits is asked about once that card is answered", () =>
  inFolder(async (folder) => {
    for (const confirmed of [true, false]) {
      const application = await approved(folder);
      const run = await atTime(folder, NOW, startRun(application, "codex"));
      await atTime(folder, NOW, askFrame(run, FRAME));
      await atTime(folder, NOW, handOffPortal(run, SIGN_IN));
      await atTime(folder, NOW, endRun(run, "ended"));
      await atTime(folder, LATER, answer(application, confirmed, FRAMED));
      const site = { address: ON_SITE.url, domain: HOST, board: true, portal: true };
      const card = { kind: "site", ...site, at: iso(LATER) };
      assert.deepEqual(await lastEvents(folder, application, 1), [card]);
      assert.equal(await inStore(folder, dueTurn(application)), "none");
      await atTime(folder, LATER, answer(application, false, HOST));
      assert.equal(await inStore(folder, dueTurn(application)), "pack");
    }
  }));

/** The approved application taken by hand at the sign-in its fill met, with the pack kept. */
async function packed(folder: string) {
  const application = await approved(folder);
  await met(folder, application);
  await atTime(folder, LATER, answer(application, false, HOST));
  const run = await atTime(folder, LATER, startRun(application, "codex"));
  await atTime(folder, LATER, preparePack(folder, run, { answers: [], note: "Attach it." }));
  await atTime(folder, LATER, endRun(run, "ended"));
  return application;
}

/** Changes at `at` what the person said about the portal of `application`. */
async function change(folder: string, application: number, confirmed: boolean, at: number) {
  const events = (await inStore(folder, runsOf(application))).flatMap((run) => run.events);
  const card = events.findLast((event) => event.kind === "site");
  const { domain, at: asked } = card ?? { domain: "", at: "" };
  await atTime(folder, at, keepSiteAnswer(application, { domain, asked, confirmed, change: true }));
}

/** A fill of `application` that asks a question, and hands the form over with it open when `ready`. */
async function asking(folder: string, application: number, ready: boolean) {
  const run = await atTime(folder, LATER, startRun(application, "codex"));
  await atTime(folder, LATER, askQuestion(run, { question: "Which forklift can you drive?" }));
  const handoff = { reason: "ready_to_submit", message: "Read it, then submit it." } as const;
  if (ready) await atTime(folder, LATER, handOff(run, handoff));
  await atTime(folder, LATER, endRun(run, "ended"));
}

void test("a late answer to the last fill's question leaves the pack ready once the person is back to by hand", () =>
  inFolder(async (folder) => {
    const application = await packed(folder);
    const before = await waitsOf(folder, application);
    await change(folder, application, true, LATER + MINUTE);
    await asking(folder, application, false);
    const [open] = await inStore(folder, waitingQuestions(application));
    await change(folder, application, false, LATER + 2 * MINUTE);
    assert.deepEqual(await waitsOf(folder, application), before);
    // A phone can send its answer just as the computer goes back to by hand.
    const late = { number: open?.number ?? 0, text: "A reach truck", save: false };
    await atTime(folder, LATER + 3 * MINUTE, answerQuestion(application, late));
    const events = (await inStore(folder, runsOf(application))).flatMap((run) => run.events);
    assert.equal(events.at(-1)?.kind, "answer");
    assert.deepEqual(await status(folder), [{ status: "ready" }]);
    assert.deepEqual(await waitsOf(folder, application), before);
    assert.equal(before?.kind, "ready");
  }));

void test("a question that is open again after a correction waits, and the form it belongs to is not ready", () =>
  inFolder(async (folder) => {
    const application = await packed(folder);
    await change(folder, application, true, LATER + MINUTE);
    await asking(folder, application, true);
    await change(folder, application, false, LATER + 2 * MINUTE);
    assert.deepEqual(await status(folder), [{ status: "ready" }]);
    await change(folder, application, true, LATER + 3 * MINUTE);
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
    assert.equal((await waitsOf(folder, application))?.kind, "question");
  }));
