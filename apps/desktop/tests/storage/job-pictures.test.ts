// The pictures the person attached go to each turn after the site is confirmed, and to none before
// it (PROGRESS, Questions 68): they go to the AI provider, and such a turn opens unconfirmed pages.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { decideAct, type Element } from "@applycalm/browser-engine/guard/act";
import { addApplication, applicationFolder, recordJob } from "@applycalm/core/applications";
import {
  folderOf,
  keepPictures,
  PictureRefused,
  shownMessages,
  toldAfterSite,
} from "@applycalm/core/attachments";
import { Effect } from "effect";
import { addCv } from "@applycalm/core/cvs";
import { chooseCv, dueTurn, proposeCv } from "@applycalm/core/fit";
import { addEntry } from "@applycalm/core/profile";
import {
  askSite,
  endRun,
  listConfirmedSites,
  proposeRoute,
  revokeConfirmedSite,
  startRun,
} from "@applycalm/core/runs";
import { approveTailoring, keepTailoring } from "@applycalm/core/tailor";
import { answerCard } from "../../../../packages/core/tests/site-card.ts";
import { fillingTurn } from "../../src/main/job-fill.ts";
import { goOn, type NextTurns } from "../../src/main/job-next.ts";
import { emailTurnScope, packTurnScope } from "../../src/main/job-pack.ts";
import { keptPictures, keptThen, pictureAddress } from "../../src/main/job-pictures.ts";
import type { TurnScope, TurnWords } from "../../src/main/job-run.ts";
import { tailoringTurn } from "../../src/main/job-tailor.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";

// Made-up data only (AGENTS.md, rule 8).
const LINK = "https://jobs.example.com/kestrel-maps/frontend";
const FORM = "https://apply.workable.example/kestrel-maps/j/frontend-maps";
const HOST = "apply.workable.example";
const JOB = {
  company: "Kestrel Maps",
  role: "Frontend Engineer, Maps",
  description: "Kestrel Maps draws the delivery maps couriers read on their phones.",
  language: "en",
};
const ENTRY = {
  type: "role" as const,
  org: "Lumen Atlas",
  title: "Frontend Engineer",
  startDate: "2021-03",
  endDate: null,
  bullets: ["Built the map renderer couriers use in 12 cities"],
  skills: ["TypeScript"],
  useInCvs: true,
  roleId: null,
};
const ON_SITE = { kind: "employer_site" as const, url: FORM, evidence: "Its careers page." };
const BY_EMAIL = { kind: "email" as const, evidence: "It gives an address." };
const ON_BOARD = { kind: "board_only" as const, evidence: "Only a job board lists this role." };
const NAME = "question-on-the-form.png";
const PICTURE = {
  name: NAME,
  bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]),
};
const SENT = [{ ...PICTURE, kind: "png" }];
const ASKS = "The form asks this.";
const FIXTURES = join(import.meta.dirname, "../../../../packages/resume-engine/tests/fixtures");
const documentFile = (name: string) => ({
  name,
  bytes: new Uint8Array(readFileSync(join(FIXTURES, name))),
});

/** What a turn tells the agent, read as the turn reads it once it is at work. */
const wordsOf = async (workspace: Workspace, scope: TurnScope): Promise<TurnWords> => {
  const { application, turn } = scope;
  const run = await workspace(startRun(application, "codex"));
  const words = typeof turn === "function" ? await turn(new AbortController().signal) : turn;
  await workspace(endRun(run, "ended"));
  return words;
};
/** The data on the last line of a turn's task. */
const dataOf = ({ task }: TurnWords): unknown => JSON.parse(task.slice(task.lastIndexOf("\n") + 1));
const named = (words: TurnWords) => {
  const data = dataOf(words);
  return typeof data === "object" && data !== null && "pictures" in data ? data.pictures : "none";
};

/** An application whose job is kept on `route`, its site confirmed if it has one, with one CV. */
async function ready(
  folder: string,
  workspace: Workspace,
  route: typeof ON_SITE | typeof BY_EMAIL | typeof ON_BOARD,
) {
  const unnamed = { company: null, roleTitle: null, location: null, sourceUrl: LINK };
  const application = await workspace(addApplication({ ...unnamed, status: "in_progress" }));
  await workspace(recordJob(folder, application, JOB));
  const run = await workspace(startRun(application, "codex"));
  await workspace(proposeRoute(run, route));
  if (route.kind === "employer_site") {
    await workspace(askSite(run, HOST));
    await workspace(answerCard(application, { domain: HOST, confirmed: true }));
  }
  await workspace(endRun(run, "ended"));
  const entry = await workspace(addEntry(ENTRY));
  const cv = await workspace(
    addCv({
      name: "Maps",
      language: "en",
      title: "Frontend engineer",
      summary: "Frontend engineer who draws maps.",
      entryIds: [entry],
      template: "clean-classic",
    }),
  );
  return { application, cv };
}

/** The application with its CV proposed, chosen, tailored and approved. */
async function approve(workspace: Workspace, application: number, cv: number) {
  const run = await workspace(startRun(application, "codex"));
  await workspace(
    proposeCv(run, { cv, reasons: ["It shows the map work"], fit: { strengths: [], gaps: [] } }),
  );
  await workspace(chooseCv(application, cv, "en"));
  await workspace(keepTailoring(run, []));
  await workspace(approveTailoring(application, [], "resume.pdf"));
  await workspace(endRun(run, "ended"));
}

/** Turns that note each scope that ran, and end badly, so nothing follows one. */
function noting(folder: string, workspace: Workspace) {
  const ran: TurnScope[] = [];
  const next: NextTurns = {
    workspace,
    folder,
    changed: () => undefined,
    playbooks: [],
    appLanguage: () => "en",
    runTurn: (scope) => {
      if (!("search" in scope)) ran.push(scope);
      return Promise.resolve(false);
    },
    runIfIdle: () => Promise.resolve(false),
  };
  return { next, ran };
}

async function inFolder(body: (folder: string, workspace: Workspace) => Promise<void>) {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-pictures-"));
  try {
    await body(folder, openWorkspace(folder));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

void test("the fit, tailoring and fill turns on a confirmed site are each sent the person's picture, named in their data", () =>
  inFolder(async (folder, workspace) => {
    const { application, cv } = await ready(folder, workspace, ON_SITE);
    await workspace(keepPictures(folder, application, ASKS, [PICTURE]));
    const { next, ran } = noting(folder, workspace);
    assert.equal(await workspace(dueTurn(application)), "fit");
    await goOn(next, application, LINK);
    const run = await workspace(startRun(application, "codex"));
    await workspace(
      proposeCv(run, { cv, reasons: ["It shows the map work"], fit: { strengths: [], gaps: [] } }),
    );
    await workspace(chooseCv(application, cv, "en"));
    const tailoring = await tailoringTurn(next, application, LINK);
    await workspace(keepTailoring(run, []));
    await workspace(approveTailoring(application, [], "resume.pdf"));
    await workspace(endRun(run, "ended"));
    const filling = await fillingTurn(next, application, LINK);
    for (const scope of [...ran, tailoring.scope, filling]) {
      const words = await wordsOf(workspace, scope);
      assert.deepEqual(words.pictures, SENT);
      assert.deepEqual(named(words), [NAME]);
    }
    assert.equal(ran.length, 1);
  }));

void test("the pack turn and the email turn are each sent the person's picture, named in their data", () =>
  inFolder(async (folder, workspace) => {
    const board = await ready(folder, workspace, ON_BOARD);
    await approve(workspace, board.application, board.cv);
    await workspace(keepPictures(folder, board.application, ASKS, [PICTURE]));
    const { next } = noting(folder, workspace);
    const pack = await wordsOf(workspace, await packTurnScope(next, board.application, LINK));
    assert.deepEqual(pack.pictures, SENT);
    assert.deepEqual(named(pack), [NAME]);
    const mail = await ready(folder, workspace, BY_EMAIL);
    await approve(workspace, mail.application, board.cv);
    // The other application's picture is not this one's.
    const none = await wordsOf(workspace, await emailTurnScope(next, mail.application, LINK));
    assert.deepEqual(none.pictures, []);
    assert.equal(named(none), "none");
    await workspace(keepPictures(folder, mail.application, ASKS, [PICTURE]));
    const email = await wordsOf(workspace, await emailTurnScope(next, mail.application, LINK));
    assert.deepEqual(email.pictures, SENT);
    assert.deepEqual(named(email), [NAME]);
  }));

// Whether a picture may go into a form's upload field is the owner's to say (PROGRESS, Next 148).
// Until then the guard, which lets the agent upload any file of the application's folder to a
// confirmed site, must find a picture's file outside it.
void test("the guard refuses to upload a picture's file to a form of the confirmed site", () =>
  inFolder(async (folder, workspace) => {
    const { application } = await ready(folder, workspace, ON_SITE);
    await workspace(keepPictures(folder, application, ASKS, [PICTURE]));
    const own = await workspace(applicationFolder(application));
    assert.ok(own !== null);
    const kept = readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((file) =>
      file.endsWith(".png"),
    );
    assert.equal(kept.length, 1);
    const field: Element = { role: "button", name: "CV", tag: "input", type: "file", inForm: true };
    const context = {
      page: `https://${HOST}/apply`,
      confirmedSites: [`https://${HOST}/apply`],
      playbook: undefined,
      applicationFolder: join(folder, own),
    };
    for (const path of kept.map((file) => join(folder, file)))
      assert.deepEqual(decideAct({ kind: "upload", ref: "e1", path }, field, context), {
        verdict: "refuse",
        reason: "outside_application_folder",
      });
  }));

void test("once the site's yes is taken back, the job turn is sent no picture and no name of one", () =>
  inFolder(async (folder, workspace) => {
    const { application } = await ready(folder, workspace, ON_SITE);
    await workspace(keepPictures(folder, application, ASKS, [PICTURE]));
    const [site] = await workspace(listConfirmedSites);
    assert.ok(site !== undefined);
    await workspace(revokeConfirmedSite(site.id));
    assert.equal(await workspace(dueTurn(application)), "job");
    const { next, ran } = noting(folder, workspace);
    await goOn(next, application, LINK);
    const [scope] = ran;
    assert.ok(scope !== undefined);
    const job = await wordsOf(workspace, scope);
    assert.equal(job.pictures, undefined);
    assert.equal(named(job), "none");
    assert.doesNotMatch(`${job.prompt}${job.task}`, /picture|question-on-the-form/i);
    // The person's message is theirs to read in any turn. Its picture is not.
    assert.match(job.task, /The form asks this/);
  }));

void test("PDF and Word attachments keep only local text and reach the agent after confirmation", () =>
  inFolder(async (folder, workspace) => {
    const { application } = await ready(folder, workspace, ON_SITE);
    const pdf = documentFile("cv.pdf");
    const word = { ...documentFile("cv.docx"), name: "ملف.docx" };
    const id = String(application);
    const sent = { application: id, text: ASKS, pictures: [pdf, PICTURE, word] };
    let started = false;
    process.once("worker", () => {
      started = true;
    });
    assert.deepEqual(await keptPictures(workspace, folder, sent), { kept: true });
    assert.ok(started, "Document parsing must leave the main thread free");
    const dir = folderOf(folder, application);
    assert.deepEqual(readdirSync(dir).toSorted(), ["1.txt", "2.png", "3.txt"]);
    const documents = [pdf, word].map(({ name }, index) => {
      const text = readFileSync(join(dir, index === 0 ? "1.txt" : "3.txt"), "utf8");
      assert.match(text, /Rana Example/);
      assert.match(text, /رنا مثال/);
      return { name, text };
    });
    assert.equal(await pictureAddress(workspace, folder, { application: id, picture: 1 }), null);
    const [message] = await workspace(shownMessages(application));
    assert.deepEqual(message?.pictures, [{ id: 2, name: NAME }]);
    assert.deepEqual(message?.documents, [
      { id: 1, name: pdf.name, size: pdf.bytes.length },
      { id: 3, name: word.name, size: word.bytes.length },
    ]);
    await workspace(startRun(application, "codex"));
    const seen = await workspace(toldAfterSite(folder, application));
    assert.deepEqual(seen.documents, documents);
    assert.deepEqual(seen.pictures, SENT);
    const [site] = await workspace(listConfirmedSites);
    assert.ok(site);
    await workspace(revokeConfirmedSite(site.id));
    assert.doesNotMatch(
      JSON.stringify(await workspace(toldAfterSite(folder, application))),
      /Rana Example|cv.pdf|ملف.docx/,
    );
    assert.deepEqual(await keptPictures(workspace, folder, sent), { kept: false, reason: "early" });
  }));

void test("a long document is refused whole and one at the limit keeps its full text", () =>
  inFolder(async (folder, workspace) => {
    const { application } = await ready(folder, workspace, ON_SITE);
    const name = "portfolio.docx";
    const text = "م".repeat(20_000);
    const send = (content: string) =>
      keepPictures(folder, application, ASKS, [{ name, size: 500, text: content }]);
    assert.deepEqual(
      await workspace(Effect.flip(send(text + "b"))),
      new PictureRefused({ reason: "longText", picture: name }),
    );
    await workspace(send(text));
    await workspace(startRun(application, "codex"));
    const told = await workspace(toldAfterSite(folder, application));
    assert.deepEqual(told.documents, [{ name, text }]);
    assert.deepEqual(told.messages, [ASKS]);
    assert.deepEqual(
      await workspace(Effect.flip(send("x"))),
      new PictureRefused({ reason: "textTotal" }),
    );
    assert.equal((await workspace(shownMessages(application))).length, 1);
  }));

void test("a blank PDF or damaged DOCX leaves the whole message unsent", () =>
  inFolder(async (folder, workspace) => {
    const { application } = await ready(folder, workspace, ON_SITE);
    const sent = {
      application: String(application),
      text: ASKS,
      pictures: [PICTURE, documentFile("blank.pdf")],
    };
    assert.deepEqual(await keptPictures(workspace, folder, sent), {
      kept: false,
      reason: "noText",
      picture: "blank.pdf",
    });
    const bytes = new TextEncoder().encode("PK\u0003\u0004word/document.xml");
    const damaged = { name: "damaged.docx", bytes };
    assert.deepEqual(await keptPictures(workspace, folder, { ...sent, pictures: [damaged] }), {
      kept: false,
      reason: "unreadable",
      picture: damaged.name,
    });
    assert.deepEqual(await workspace(shownMessages(application)), []);
  }));

void test("the page's message is kept with its pictures, and what refuses them comes back as its reason", () =>
  inFolder(async (folder, workspace) => {
    const { application } = await ready(folder, workspace, ON_SITE);
    const sent = { application: String(application), text: ASKS, pictures: [PICTURE] };
    assert.deepEqual(await keptPictures(workspace, folder, sent), { kept: true });
    assert.deepEqual(
      (await workspace(shownMessages(application))).map(({ text, pictures }) => ({
        text,
        pictures,
      })),
      [{ text: ASKS, pictures: [{ id: 1, name: NAME }] }],
    );
    // A CV is no picture, whatever the page says of it.
    const cv = { name: "cv.png", bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]) };
    assert.deepEqual(await keptPictures(workspace, folder, { ...sent, pictures: [PICTURE, cv] }), {
      kept: false,
      reason: "kind",
      picture: "cv.png",
    });
    assert.equal((await workspace(shownMessages(application))).length, 1);
  }));

void test("before the site is confirmed the page's pictures are refused as too early, and its words are not kept", () =>
  inFolder(async (folder, workspace) => {
    const application = await workspace(
      addApplication({
        company: null,
        roleTitle: null,
        location: null,
        sourceUrl: LINK,
        status: "in_progress",
      }),
    );
    const sent = { application: String(application), text: ASKS, pictures: [PICTURE] };
    assert.deepEqual(await keptPictures(workspace, folder, sent), { kept: false, reason: "early" });
    assert.deepEqual(await workspace(shownMessages(application)), []);
  }));

void test("a kept message is answered as kept even when what follows it fails, and a refused one starts nothing", () =>
  inFolder(async (folder, workspace) => {
    const { application } = await ready(folder, workspace, ON_SITE);
    const sent = { application: String(application), text: ASKS, pictures: [PICTURE] };
    const followed: number[] = [];
    // The test handles the failure itself: in the app it goes to the error log.
    const failures: Promise<void>[] = [];
    const failing = (id: number) => {
      followed.push(id);
      const failed = Promise.reject<void>(new Error("The turn did not start"));
      failures.push(failed.catch(() => undefined));
      return failed;
    };
    assert.deepEqual(await keptThen(workspace, folder, sent, failing), { kept: true });
    await Promise.all(failures);
    assert.deepEqual(followed, [application]);
    assert.equal((await workspace(shownMessages(application))).length, 1);
    const cv = { name: "cv.png", bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]) };
    assert.deepEqual(await keptThen(workspace, folder, { ...sent, pictures: [cv] }, failing), {
      kept: false,
      reason: "kind",
      picture: "cv.png",
    });
    assert.deepEqual(followed, [application]);
  }));

void test("attachments sent to an application that is gone fail, as any message to it does", () =>
  inFolder(async (folder, workspace) => {
    for (const file of [PICTURE, documentFile("cv.docx")]) {
      const sent = { application: "41", text: ASKS, pictures: [file] };
      await assert.rejects(keptPictures(workspace, folder, sent), /ApplicationNotFound/);
    }
  }));

void test("the page is given its application's picture as an address of the kind its bytes had, and no other's", () =>
  inFolder(async (folder, workspace) => {
    const { application } = await ready(folder, workspace, ON_SITE);
    const other = await ready(folder, workspace, BY_EMAIL);
    await workspace(keepPictures(folder, application, ASKS, [PICTURE]));
    const mine = { application: String(application), picture: 1 };
    assert.equal(
      await pictureAddress(workspace, folder, mine),
      `data:image/png;base64,${Buffer.from(PICTURE.bytes).toString("base64")}`,
    );
    assert.equal(await pictureAddress(workspace, folder, { ...mine, picture: 2 }), null);
    assert.equal(
      await pictureAddress(workspace, folder, {
        application: String(other.application),
        picture: 1,
      }),
      null,
    );
  }));
