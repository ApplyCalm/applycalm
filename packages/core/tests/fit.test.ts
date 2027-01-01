// The fit card's CV: the agent proposes one of the person's CVs for the job, and only the person's
// choice sets it (ARCHITECTURE §7, step 2). Claude chose the shapes while the owner was away.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Schema } from "effect";
import { addApplication, keepFoundLink, listApplications, recordJob } from "../src/applications.ts";
import { addCv, CvNotFound, listCvs } from "../src/cvs.ts";
import {
  chooseCv,
  cvsForAgent,
  CvProposal,
  dueTurn,
  FitAnswered,
  FitOpen,
  jobFit,
  JobNotRecorded,
  messageStarts,
  NoFitProposed,
  NoRouteYet,
  noteNoCv,
  proposeCv,
  recordedJob,
  SiteNotConfirmed,
  skipFit,
} from "../src/fit.ts";
import { keepMessage } from "../src/messages.ts";
import { keepPostingAnswer } from "../src/postings.ts";
import { addEntry, updateEntry } from "../src/profile.ts";
import {
  askSite,
  endRun,
  proposeRoute,
  RunEnded,
  runsOf,
  SiteAskOpen,
  startRun,
} from "../src/runs.ts";
import { storageLayer } from "../src/storage.ts";
import { keptRecord, moveApplication } from "../src/tracking.ts";
import { inFolder, run } from "./folder.ts";

import {
  KESTREL,
  JOB,
  FIT,
  LATER_FIT,
  ROLE,
  KEPT_OUT,
  cvOf,
  REASONS,
  HOST,
  BOARD,
  ON_SITE,
  NOW,
  MINUTE,
  iso,
  atTime,
  failure,
  recorded,
  columns,
} from "./fit-job.ts";
import { answerCard } from "./site-card.ts";

void test("the agent reads each CV with the entries it shows, leaving out those kept out of CVs", () =>
  inFolder(async (folder) => {
    const role = await atTime(folder, NOW, addEntry(ROLE));
    const night = await atTime(folder, NOW, addEntry({ ...KEPT_OUT, useInCvs: true }));
    const cv = await atTime(folder, NOW, addCv(cvOf("Maps", [night, role])));
    // No CV may be saved with an entry kept out of CVs, so the entry is kept out after its CV is
    // saved, as `updateEntry` alone still lets a caller do. The readers leave such an entry out.
    await atTime(folder, NOW, updateEntry(night, KEPT_OUT));
    assert.deepEqual(await run(storageLayer(folder), cvsForAgent), [
      {
        id: cv,
        name: "Maps",
        language: "en",
        title: "Frontend engineer",
        summary: "Frontend engineer who draws maps.",
        entryIds: [role],
        lastUsedAt: null,
      },
    ]);
  }));

void test("a proposal keeps the CV and why in the run's feed, and the fit card waits on the person", () =>
  inFolder(async (folder) => {
    const { application, runId, support } = await recorded(folder);
    // The first turn reads no profile, so a job kept has no fit until a CV is proposed.
    assert.equal(await run(storageLayer(folder), jobFit(application)), null);
    await atTime(
      folder,
      NOW + MINUTE,
      proposeCv(runId, { cv: support, reasons: REASONS, fit: FIT }),
    );
    assert.deepEqual(await run(storageLayer(folder), jobFit(application)), FIT);
    const [kept] = await run(storageLayer(folder), runsOf(application));
    assert.deepEqual(kept?.events.at(-1), {
      kind: "fit",
      cv: support,
      reasons: REASONS,
      at: iso(NOW + MINUTE),
    });
    assert.deepEqual(await columns(folder), [{ status: "needs_you", cv: null }]);
    assert.equal(await dueOf(folder, application), "none");
  }));

/** All that a proposal or a choice may change of `application`, with the row of each one. */
const savedFit = async (folder: string, application: number) => ({
  rows: await columns(folder),
  listed: await run(storageLayer(folder), listApplications),
  fit: await run(storageLayer(folder), jobFit(application)),
  runs: await run(storageLayer(folder), runsOf(application)),
});

void test("a CV that is not the person's, or a job not read yet, is refused, and nothing is kept", () =>
  inFolder(async (folder) => {
    const { application, runId, maps } = await recorded(folder);
    const before = await savedFit(folder, application);
    const unknown = await failure(
      folder,
      proposeCv(runId, { cv: maps + 100, reasons: REASONS, fit: FIT }),
    );
    assert.ok(unknown instanceof CvNotFound);
    assert.deepEqual(await savedFit(folder, application), before);
    const unread = await atTime(folder, NOW, addApplication(KESTREL));
    const unreadRun = await atTime(folder, NOW, startRun(unread, "codex"));
    const started = await savedFit(folder, unread);
    const early = await failure(
      folder,
      proposeCv(unreadRun, { cv: maps, reasons: REASONS, fit: FIT }),
    );
    assert.ok(early instanceof JobNotRecorded);
    assert.deepEqual(await savedFit(folder, unread), started);
  }));

void test("while a fit card or a site question waits on the person, the run proposes no CV", () =>
  inFolder(async (folder) => {
    const { application, runId, maps, support } = await recorded(folder);
    await atTime(folder, NOW, proposeCv(runId, { cv: maps, reasons: REASONS, fit: FIT }));
    const again = await failure(
      folder,
      proposeCv(runId, { cv: support, reasons: REASONS, fit: LATER_FIT }),
    );
    assert.ok(again instanceof FitOpen);
    assert.deepEqual(await run(storageLayer(folder), jobFit(application)), FIT);

    const other = await inSecond(folder);
    const asked = await failure(
      folder,
      proposeCv(other.runId, { cv: maps, reasons: REASONS, fit: FIT }),
    );
    assert.ok(asked instanceof SiteAskOpen);
  }));

/** A second recorded application of the folder, whose run asks about its site. */
const inSecond = async (folder: string) => {
  const application = await atTime(folder, NOW, addApplication(KESTREL));
  await atTime(folder, NOW, recordJob(folder, application, JOB));
  const runId = await atTime(folder, NOW, startRun(application, "codex"));
  await atTime(folder, NOW, proposeRoute(runId, ON_SITE));
  await atTime(folder, NOW, askSite(runId, HOST));
  return { application, runId };
};

void test("a proposal waits for a route, and on the employer's site for the person's yes", () =>
  inFolder(async (folder) => {
    const { application, runId, maps } = await recorded(folder, false);
    const proposal = { cv: maps, reasons: REASONS, fit: FIT };
    assert.ok((await failure(folder, proposeCv(runId, proposal))) instanceof NoRouteYet);
    assert.equal(await run(storageLayer(folder), jobFit(application)), null);
    await atTime(folder, NOW, proposeRoute(runId, ON_SITE));
    assert.ok((await failure(folder, proposeCv(runId, proposal))) instanceof SiteNotConfirmed);
    await atTime(folder, NOW, askSite(runId, HOST));
    assert.ok((await failure(folder, proposeCv(runId, proposal))) instanceof SiteAskOpen);
    await atTime(folder, NOW, answerCard(application, { domain: HOST, confirmed: true }));
    await atTime(folder, NOW + MINUTE, proposeCv(runId, proposal));
    const [kept] = await run(storageLayer(folder), runsOf(application));
    assert.equal(kept?.events.at(-1)?.kind, "fit");
  }));

void test("a run that ended proposes no CV", () =>
  inFolder(async (folder) => {
    const { runId, maps } = await recorded(folder);
    await atTime(folder, NOW, endRun(runId, "ended"));
    const late = await failure(folder, proposeCv(runId, { cv: maps, reasons: REASONS, fit: FIT }));
    assert.ok(late instanceof RunEnded);
  }));

void test("the person's choice sets the application's CV, marks it used, and the agent works on", () =>
  inFolder(async (folder) => {
    const { application, runId, maps, support } = await recorded(folder);
    await atTime(folder, NOW, proposeCv(runId, { cv: support, reasons: REASONS, fit: FIT }));
    await atTime(folder, NOW + MINUTE, chooseCv(application, maps, "en"));
    const [kept] = await run(storageLayer(folder), runsOf(application));
    assert.deepEqual(kept?.events.at(-1), { kind: "cvChoice", cv: maps, at: iso(NOW + MINUTE) });
    assert.deepEqual(await columns(folder), [{ status: "in_progress", cv: maps }]);
    assert.equal(await dueOf(folder, application), "tailor");
    const used = await run(storageLayer(folder), listCvs);
    assert.deepEqual(
      used.map((cv) => [cv.id, cv.lastUsedAt]),
      [
        [maps, iso(NOW + MINUTE)],
        [support, null],
      ],
    );
  }));

void test("a choice after the person moved the application out of work sets its CV, and the move stays", () =>
  inFolder(async (folder) => {
    const { application, runId, maps } = await recorded(folder);
    await atTime(folder, NOW, proposeCv(runId, { cv: maps, reasons: REASONS, fit: FIT }));
    await atTime(folder, NOW, moveApplication(application, "archived"));
    await atTime(folder, NOW + MINUTE, chooseCv(application, maps, "en"));
    assert.deepEqual(await columns(folder), [{ status: "archived", cv: maps }]);
  }));

void test("a choice with no fit card waiting, or of a CV that is not there, changes nothing", () =>
  inFolder(async (folder) => {
    const { application, runId, maps, support } = await recorded(folder);
    const before = await savedFit(folder, application);
    const none = await failure(folder, chooseCv(application, maps, "en"));
    assert.ok(none instanceof NoFitProposed);
    assert.deepEqual(await savedFit(folder, application), before);
    await atTime(folder, NOW, proposeCv(runId, { cv: maps, reasons: REASONS, fit: FIT }));
    const proposed = await savedFit(folder, application);
    const gone = await failure(folder, chooseCv(application, maps + 100, "en"));
    assert.ok(gone instanceof CvNotFound);
    assert.deepEqual(await savedFit(folder, application), proposed);
    await atTime(folder, NOW, chooseCv(application, maps, "en"));
    const chosen = await savedFit(folder, application);
    const twice = await failure(folder, chooseCv(application, support, "de"));
    assert.ok(twice instanceof NoFitProposed);
    assert.deepEqual(await savedFit(folder, application), chosen);
    assert.deepEqual(await columns(folder), [{ status: "in_progress", cv: maps }]);
  }));

void test("a proposal gives one to six reasons, each one short line", () => {
  const valid = Schema.is(CvProposal);
  assert.equal(valid({ cv: 1, reasons: REASONS, fit: FIT }), true);
  assert.equal(valid({ cv: 1, reasons: [], fit: FIT }), false);
  assert.equal(
    valid({ cv: 1, reasons: Array.from({ length: 7 }, () => "Short"), fit: FIT }),
    false,
  );
  assert.equal(valid({ cv: 1, reasons: ["x".repeat(301)], fit: FIT }), false);
  // A gap the list did not name is one more short line, which most proposals have none of.
  assert.equal(valid({ cv: 1, reasons: REASONS, fit: FIT, newGap: "You have no German" }), true);
  assert.equal(valid({ cv: 1, reasons: REASONS, fit: FIT, newGap: "" }), false);
  assert.equal(valid({ cv: 1, reasons: REASONS, fit: FIT, newGap: "x".repeat(301) }), false);
  // The fit is the strengths that match the job and its real gaps, at most 12 short lines of each.
  assert.equal(valid({ cv: 1, reasons: REASONS }), false);
  const many = Array.from({ length: 13 }, () => "Short");
  assert.equal(valid({ cv: 1, reasons: REASONS, fit: { strengths: many, gaps: [] } }), false);
  assert.equal(valid({ cv: 1, reasons: REASONS, fit: { strengths: [], gaps: [""] } }), false);
  assert.equal(valid({ cv: 1, reasons: REASONS, fit: { strengths: [], gaps: [] } }), true);
});

const dueOf = (folder: string, application: number) =>
  run(storageLayer(folder), dueTurn(application));

void test("the first turn is due until the job and its route are kept, and its site confirmed", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(KESTREL));
    const runId = await atTime(folder, NOW, startRun(application, "codex"));
    assert.equal(await dueOf(folder, application), "job");
    await atTime(folder, NOW, recordJob(folder, application, JOB));
    assert.equal(await dueOf(folder, application), "job");
    await atTime(folder, NOW, proposeRoute(runId, ON_SITE));
    assert.equal(await dueOf(folder, application), "job");
    await atTime(folder, NOW, askSite(runId, HOST));
    assert.equal(await dueOf(folder, application), "none");
    await atTime(folder, NOW, answerCard(application, { domain: HOST, confirmed: true }));
    assert.equal(await dueOf(folder, application), "noCv");
    const role = await atTime(folder, NOW, addEntry(ROLE));
    await atTime(folder, NOW, addCv(cvOf("Maps", [role])));
    assert.equal(await dueOf(folder, application), "fit");
  }));

void test("an application started from words is due its search until a link is kept, then its first turn", () =>
  inFolder(async (folder) => {
    const named = { ...KESTREL, sourceUrl: null };
    const application = await atTime(folder, NOW, addApplication(named));
    await atTime(folder, NOW, keepMessage(application, "Kestrel Maps, frontend engineer"));
    assert.equal(await dueOf(folder, application), "search");
    // A search that found no page ends its run, and the search is due again.
    const searched = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, endRun(searched, "failed", { kind: "ended", reason: "noPage" }));
    assert.equal(await dueOf(folder, application), "search");
    await atTime(folder, NOW, keepFoundLink(application, KESTREL.sourceUrl ?? ""));
    assert.equal(await dueOf(folder, application), "job");
    const moved = await atTime(folder, NOW, addApplication(named));
    await atTime(folder, NOW, keepMessage(moved, "Kestrel Maps, frontend engineer"));
    await atTime(folder, NOW, moveApplication(moved, "archived"));
    assert.equal(await dueOf(folder, moved), "none");
  }));

void test("Skip closes the fit card and archives the application, so a choice after it changes nothing", () =>
  inFolder(async (folder) => {
    const { application, runId, maps } = await recorded(folder);
    assert.ok((await failure(folder, skipFit(application))) instanceof NoFitProposed);
    await atTime(folder, NOW, proposeCv(runId, { cv: maps, reasons: REASONS, fit: FIT }));
    await atTime(folder, NOW + MINUTE, skipFit(application));
    const [kept] = await run(storageLayer(folder), runsOf(application));
    assert.deepEqual(kept?.events.at(-1), { kind: "skip", at: iso(NOW + MINUTE) });
    assert.deepEqual(await columns(folder), [{ status: "archived", cv: null }]);
    // Skip is the person's move to Archived, which the record's Activity lists (Questions 16).
    const { moves } = await run(storageLayer(folder), keptRecord(folder, application));
    assert.deepEqual(moves, [{ status: "archived", at: iso(NOW + MINUTE) }]);
    assert.ok((await failure(folder, chooseCv(application, maps, "en"))) instanceof NoFitProposed);
    assert.ok((await failure(folder, skipFit(application))) instanceof NoFitProposed);
    assert.equal(await dueOf(folder, application), "none");
  }));

void test("a fit card skipped, then moved back into work, waits on the person again (Next 13)", () =>
  inFolder(async (folder) => {
    const { application, runId, maps } = await recorded(folder);
    await atTime(folder, NOW, proposeCv(runId, { cv: maps, reasons: REASONS, fit: FIT }));
    await atTime(folder, NOW + MINUTE, skipFit(application));
    await atTime(folder, NOW + 2 * MINUTE, moveApplication(application, "in_progress"));
    // The card waits, so no turn is due until the person answers it again.
    assert.equal(await dueOf(folder, application), "none");
    await atTime(folder, NOW + 3 * MINUTE, chooseCv(application, maps, "en"));
    assert.deepEqual(await columns(folder), [{ status: "in_progress", cv: maps }]);
    assert.equal(await dueOf(folder, application), "tailor");
  }));

void test("a fit card skipped stays skipped when moved back after its posting closed (§6.3)", () =>
  inFolder(async (folder) => {
    const { application, runId, maps } = await recorded(folder);
    await atTime(folder, NOW, proposeCv(runId, { cv: maps, reasons: REASONS, fit: FIT }));
    await atTime(folder, NOW + MINUTE, skipFit(application));
    await atTime(folder, NOW + 2 * MINUTE, keepPostingAnswer(application, "closed"));
    await atTime(folder, NOW + 3 * MINUTE, moveApplication(application, "in_progress"));
    assert.ok((await failure(folder, chooseCv(application, maps, "en"))) instanceof NoFitProposed);
    assert.ok((await failure(folder, skipFit(application))) instanceof NoFitProposed);
    assert.deepEqual(await columns(folder), [{ status: "in_progress", cv: null }]);
  }));

void test("an unanswered fit card closes once its posting closed before applying (Next 64)", () =>
  inFolder(async (folder) => {
    const { application, runId, maps } = await recorded(folder);
    await atTime(folder, NOW, proposeCv(runId, { cv: maps, reasons: REASONS, fit: FIT }));
    await atTime(folder, NOW + MINUTE, keepPostingAnswer(application, "closed"));
    assert.ok((await failure(folder, chooseCv(application, maps, "en"))) instanceof NoFitProposed);
    assert.ok((await failure(folder, skipFit(application))) instanceof NoFitProposed);
    assert.deepEqual(await columns(folder), [{ status: "needs_you", cv: null }]);
  }));

void test("a fit card skipped again after the move back archives the application again", () =>
  inFolder(async (folder) => {
    const { application, runId, maps } = await recorded(folder);
    await atTime(folder, NOW, proposeCv(runId, { cv: maps, reasons: REASONS, fit: FIT }));
    await atTime(folder, NOW + MINUTE, skipFit(application));
    await atTime(folder, NOW + 2 * MINUTE, moveApplication(application, "in_progress"));
    await atTime(folder, NOW + 3 * MINUTE, skipFit(application));
    assert.deepEqual(await columns(folder), [{ status: "archived", cv: null }]);
    assert.ok((await failure(folder, chooseCv(application, maps, "en"))) instanceof NoFitProposed);
    // A move to another status that is not at work leaves the card closed.
    await atTime(folder, NOW + 4 * MINUTE, moveApplication(application, "interview"));
    assert.ok((await failure(folder, chooseCv(application, maps, "en"))) instanceof NoFitProposed);
  }));

void test("once the person chose a CV or skipped, the run proposes no other, and nothing changes", () =>
  inFolder(async (folder) => {
    const { application, runId, maps, support } = await recorded(folder);
    await atTime(folder, NOW, proposeCv(runId, { cv: support, reasons: REASONS, fit: FIT }));
    await atTime(folder, NOW, skipFit(application));
    const first = await savedFit(folder, application);
    const skipped = await failure(
      folder,
      proposeCv(runId, { cv: maps, reasons: REASONS, fit: LATER_FIT }),
    );
    assert.ok(skipped instanceof FitAnswered);
    assert.deepEqual(await savedFit(folder, application), first);
    assert.deepEqual(await columns(folder), [{ status: "archived", cv: null }]);
    assert.deepEqual(await run(storageLayer(folder), jobFit(application)), FIT);

    const other = await recorded(folder);
    await atTime(folder, NOW, proposeCv(other.runId, { cv: support, reasons: REASONS, fit: FIT }));
    await atTime(folder, NOW, chooseCv(other.application, maps, "en"));
    const second = await savedFit(folder, other.application);
    const later = { cv: support, reasons: ["It covers the second role."], fit: LATER_FIT };
    const chosen = await failure(folder, proposeCv(other.runId, later));
    assert.ok(chosen instanceof FitAnswered);
    assert.deepEqual(await savedFit(folder, other.application), second);
    const [, kept] = await columns(folder);
    assert.deepEqual(kept, { status: "in_progress", cv: maps });
  }));

void test("with no CV to propose, the application's last run says so, at the time it is asked", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(KESTREL));
    await atTime(folder, NOW, startRun(application, "codex"));
    const last = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, endRun(last, "ended"));
    await atTime(folder, NOW + MINUTE, noteNoCv(application));
    const [first, second] = await run(storageLayer(folder), runsOf(application));
    assert.deepEqual(first?.events, []);
    assert.deepEqual(second?.events, [{ kind: "noCv", at: iso(NOW + MINUTE) }]);
  }));

void test("the recorded job reads back as the agent kept it, and keeping it again leaves the fit", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(KESTREL));
    const early = await failure(folder, recordedJob(folder, application));
    assert.ok(early instanceof JobNotRecorded);
    assert.equal(await run(storageLayer(folder), jobFit(application)), null);
    // A posting's text may hold the lines that frame the file's data.
    const job = { ...JOB, description: "About us\n---\n\nWe draw maps.\n" };
    await atTime(folder, NOW, recordJob(folder, application, job));
    assert.deepEqual(await run(storageLayer(folder), recordedJob(folder, application)), job);
    assert.equal(await run(storageLayer(folder), jobFit(application)), null);
    const runId = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, proposeRoute(runId, BOARD));
    const cv = await atTime(
      folder,
      NOW,
      addCv(cvOf("Maps", [await atTime(folder, NOW, addEntry(ROLE))])),
    );
    await atTime(folder, NOW, proposeCv(runId, { cv, reasons: REASONS, fit: FIT }));
    await atTime(folder, NOW, recordJob(folder, application, JOB));
    assert.deepEqual(await run(storageLayer(folder), jobFit(application)), FIT);
  }));

// Until 2026-12-08 the first turn wrote the fit, and job.md held it beside the company and role.
void test("a job kept when its file still held a fit reads back, without the fit", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(KESTREL));
    const dir = await atTime(folder, NOW, recordJob(folder, application, JOB));
    const head = JSON.stringify({ company: JOB.company, role: JOB.role, fit: FIT });
    writeFileSync(join(folder, dir, "job.md"), `---\n${head}\n---\n\n${JOB.description}\n`);
    assert.deepEqual(await run(storageLayer(folder), recordedJob(folder, application)), JOB);
  }));

void test("a message starts the turn that is due, but no fill, no search and nothing when none is due", () => {
  const starts = (["job", "fit", "tailor", "pack", "email", "noCv"] as const).map(messageStarts);
  assert.deepEqual(starts, [true, true, true, true, true, true]);
  // The tab is the person's until Hand back, and a search reads the starting words alone.
  assert.deepEqual((["fill", "search", "none"] as const).map(messageStarts), [false, false, false]);
});
