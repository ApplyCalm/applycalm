// Prepared packs (Journey C1) and email drafts (Journey C2): stored as 0600 JSON files in the
// application's folder and recorded as run events after Approve CV (ARCHITECTURE §3.6).
import assert from "node:assert/strict";
import { mkdirSync, readdirSync, rmdirSync } from "node:fs";
import { readFile, stat, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { type Effect, Schema } from "effect";
import type { SqlClient } from "effect/sql";
import { addApplication, applicationFolder, recordJob, statusOf } from "../src/applications.ts";
import { addCv } from "../src/cvs.ts";
import { keepMessage, startsOnMessage, takeMessages, toldMessages } from "../src/messages.ts";
import { chooseCv, dueTurn, proposeCv } from "../src/fit.ts";
import {
  AlreadyPrepared,
  CvNotApproved,
  EmailDraftInput,
  InvalidEmailDraft,
  keepEmailDraft,
  latestEmailDraft,
  mailtoUrl,
  PackInput,
  preparePack,
  UnsafePath,
  WrongRoute,
} from "../src/pack.ts";
import { addEntry } from "../src/profile.ts";
import { append, endRun, proposeRoute, RunEnded, runsOf, startRun } from "../src/runs.ts";
import { approveTailoring, keepTailoring, tailoringOf } from "../src/tailor.ts";
import { inFolder } from "./folder.ts";
import { keptMode } from "./kept-mode.ts";
import { atTime, failure } from "./test-store.ts";

// Made-up data only (AGENTS.md, rule 8).
const JOB = {
  company: "Cedar Loom",
  role: "Frontend Engineer",
  description: "Apply via email to careers@cedarloom.example or through the regional board.",
  language: "en",
};
const ENTRY = {
  type: "role" as const,
  org: "Harbor Grid",
  title: "Frontend Engineer",
  startDate: "2022-01",
  endDate: null,
  bullets: ["Built accessible design systems for web apps"],
  skills: ["TypeScript", "React"],
  useInCvs: true,
  roleId: null,
};
const CV = {
  name: "Frontend CV",
  language: "en",
  title: "Frontend engineer",
  summary: "Frontend engineer focused on accessible interfaces.",
  template: "clean-classic",
};

const NOW = Date.UTC(2026, 11, 5, 10, 0);

/** Sets up an application routed as `kind`, with an approved CV when `approved` is true. */
async function setup(folder: string, kind: "board_only" | "email", approved = true) {
  const application = await atTime(
    folder,
    NOW,
    addApplication({
      company: null,
      roleTitle: null,
      location: null,
      sourceUrl: "https://jobs.example.com/cedar-loom/frontend",
      status: "in_progress",
    }),
  );
  await atTime(folder, NOW, recordJob(folder, application, JOB));
  const entry = await atTime(folder, NOW, addEntry(ENTRY));
  const cv = await atTime(folder, NOW, addCv({ ...CV, entryIds: [entry] }));
  const firstRun = await atTime(folder, NOW, startRun(application, "codex"));
  await atTime(
    folder,
    NOW + 1000,
    proposeRoute(firstRun, { kind, evidence: "Found on the posting." }),
  );
  await atTime(
    folder,
    NOW + 2000,
    proposeCv(firstRun, {
      cv,
      reasons: ["Fits the role"],
      fit: { strengths: ["Matches TypeScript work"], gaps: [] },
    }),
  );
  await atTime(folder, NOW + 3000, chooseCv(application, cv, "en"));
  await atTime(folder, NOW + 4000, keepTailoring(firstRun, []));
  if (approved) await atTime(folder, NOW + 5000, approveTailoring(application, [], "resume.pdf"));
  await atTime(folder, NOW + 6000, endRun(firstRun, "ended"));
  const nextRun = await atTime(folder, NOW + 7000, startRun(application, "codex"));
  return { application, runId: nextRun };
}

void test("board_only route asks for a pack turn after Approve CV, then saves pack.json privately", async () => {
  await inFolder(async (folder) => {
    const { application, runId } = await setup(folder, "board_only");
    assert.equal(await atTime(folder, NOW + 8000, dueTurn(application)), "pack");

    const saved = await atTime(
      folder,
      NOW + 9000,
      preparePack(folder, runId, {
        answers: [
          {
            question: "Why Cedar Loom?",
            answer: "Your work on accessible web apps fits my background at Harbor Grid.",
          },
        ],
        note: "Attach resume.pdf on the board form and paste the drafted answer.",
      }),
    );

    assert.equal(saved.file, "resume.pdf");
    assert.equal(await atTime(folder, NOW + 10_000, statusOf(application)), "ready");
    assert.equal(await atTime(folder, NOW + 10_000, dueTurn(application)), "none");

    const dir = await atTime(folder, NOW + 10_000, applicationFolder(application));
    assert.notEqual(dir, null);
    const packFile = join(folder, dir ?? "", "pack.json");
    const parsed = Schema.decodeUnknownSync(
      Schema.fromJsonString(
        Schema.Struct({
          file: Schema.String,
          answers: Schema.Array(Schema.Struct({ question: Schema.String, answer: Schema.String })),
          note: Schema.String,
        }),
      ),
    )(await readFile(packFile, "utf8"));
    assert.equal(parsed.file, "resume.pdf");
    assert.equal(parsed.answers.length, 1);
    if (process.platform !== "win32")
      assert.equal((await stat(packFile)).mode & 0o777, keptMode(0o600), "pack.json must be 0600");

    const events = (await atTime(folder, NOW + 10_000, runsOf(application))).flatMap(
      (r) => r.events,
    );
    const packEvent = events.findLast((event) => event.kind === "pack");
    assert.equal(packEvent?.kind, "pack");
    assert.equal(packEvent?.answers.length, 1);
  });
});

void test("email route asks for an email turn after Approve CV, saves email.json privately, and builds safe mailto", async () => {
  await inFolder(async (folder) => {
    const { application, runId } = await setup(folder, "email");
    assert.equal(await atTime(folder, NOW + 8000, dueTurn(application)), "email");

    const saved = await atTime(
      folder,
      NOW + 9000,
      keepEmailDraft(folder, runId, {
        to: "careers@cedarloom.example",
        subject: "Application: Frontend Engineer",
        body: "Hello Cedar Loom team,\n\nPlease find my tailored CV attached.",
      }),
    );

    assert.equal(saved.file, "resume.pdf");
    assert.equal(await atTime(folder, NOW + 10_000, statusOf(application)), "ready");
    assert.equal(await atTime(folder, NOW + 10_000, dueTurn(application)), "none");

    const dir = await atTime(folder, NOW + 10_000, applicationFolder(application));
    const emailFile = join(folder, dir ?? "", "email.json");
    const parsed = Schema.decodeUnknownSync(
      Schema.fromJsonString(
        Schema.Struct({
          to: Schema.String,
          subject: Schema.String,
          body: Schema.String,
          file: Schema.String,
        }),
      ),
    )(await readFile(emailFile, "utf8"));
    assert.equal(parsed.body, DRAFT.body);
    assert.equal(parsed.to, "careers@cedarloom.example");
    if (process.platform !== "win32")
      assert.equal(
        (await stat(emailFile)).mode & 0o777,
        keptMode(0o600),
        "email.json must be 0600",
      );

    const latest = await atTime(folder, NOW + 10_000, latestEmailDraft(application));
    assert.notEqual(latest, undefined);
    assert.deepEqual(mailtoUrl(latest ?? { to: "", subject: "", body: "" }), {
      url: "mailto:careers@cedarloom.example?subject=Application%3A%20Frontend%20Engineer&body=Hello%20Cedar%20Loom%20team%2C%0D%0A%0D%0APlease%20find%20my%20tailored%20CV%20attached.",
      bodyOmitted: false,
    });

    const duplicate = await failure(
      folder,
      keepEmailDraft(folder, runId, {
        to: "other@attacker.example",
        subject: "Second",
        body: "Should be refused",
      }),
    );
    assert.equal(duplicate instanceof AlreadyPrepared, true);
  });
});

const PACK = {
  answers: [{ question: "Why Cedar Loom?", answer: "I build accessible web apps at Harbor Grid." }],
  note: "Attach resume.pdf on the board form.",
};
const DRAFT = {
  to: "careers@cedarloom.example",
  subject: "Application: Frontend Engineer",
  body: "Hello Cedar Loom team,\n\nPlease find my tailored CV attached.",
};
/** Keeps the pack of run `runId`, as its turn's tool does. */
const keepPack = (folder: string, runId: number) =>
  atTime(folder, NOW + 9000, preparePack(folder, runId, PACK));

// Another CV approved since (bring-back.ts) makes the pack or the draft of the one before it stale.
void test("the email draft made for an earlier CV holds back none for the next one", () =>
  inFolder(async (folder) => {
    const { application, runId } = await setup(folder, "email");
    await atTime(folder, NOW + 9000, keepEmailDraft(folder, runId, DRAFT));
    await atTime(folder, NOW + 9500, endRun(runId, "ended"));
    const { cv } = await atTime(folder, NOW + 9500, tailoringOf(application));
    const patches = [{ kind: "replace_summary" as const, text: "Accessible web.", cites: [1] }];
    const next = [
      { kind: "cvChoice" as const, cv, at: new Date(NOW + 10_000).toISOString() },
      { kind: "tailor" as const, cv, patches, at: new Date(NOW + 10_000).toISOString() },
    ];
    await atTime(folder, NOW + 10_000, append(runId, next));
    assert.equal(await atTime(folder, NOW + 10_000, latestEmailDraft(application)), undefined);
    await atTime(folder, NOW + 11_000, approveTailoring(application, [0], "resume-2.pdf"));
    assert.equal(await atTime(folder, NOW + 11_000, dueTurn(application)), "email");
    const again = await atTime(folder, NOW + 12_000, startRun(application, "codex"));
    const kept = await atTime(folder, NOW + 12_000, keepEmailDraft(folder, again, DRAFT));
    assert.equal(kept.file, "resume-2.pdf");
  }));

// Gap review of 2026-12-13, finding 1: a message after the pack or the draft was never read.
void test("a message after the pack is kept starts the pack turn again, which reads it", () =>
  inFolder(async (folder) => {
    const { application, runId } = await setup(folder, "board_only");
    await keepPack(folder, runId);
    await atTime(folder, NOW + 9500, endRun(runId, "ended"));
    assert.equal(await atTime(folder, NOW + 10_000, dueTurn(application)), "none");
    await atTime(folder, NOW + 11_000, keepMessage(application, "Shorten the first answer."));
    assert.equal(await atTime(folder, NOW + 12_000, dueTurn(application)), "pack");
    assert.equal(await atTime(folder, NOW + 12_000, startsOnMessage(application)), true);
    // The turn that starts after the message reads it, so none is due once it did.
    const reply = await atTime(folder, NOW + 13_000, startRun(application, "codex"));
    await atTime(folder, NOW + 13_000, takeMessages(application));
    assert.equal(await atTime(folder, NOW + 14_000, dueTurn(application)), "none");
    // A second pack or draft that turn tries is refused, as already kept.
    const second = await failure(folder, preparePack(folder, reply, PACK));
    assert.ok(second instanceof AlreadyPrepared, String(second));
  }));

void test("a message stays unread while the pack turn that reads it is stopped", () =>
  inFolder(async (folder) => {
    const { application, runId } = await setup(folder, "board_only");
    await keepPack(folder, runId);
    await atTime(folder, NOW + 9500, endRun(runId, "ended"));
    await atTime(folder, NOW + 11_000, keepMessage(application, "Shorten the first answer."));
    const next = await atTime(folder, NOW + 13_000, startRun(application, "codex"));
    await atTime(folder, NOW + 13_000, takeMessages(application));
    const stopped = { kind: "ended" as const, reason: "byPerson" as const };
    await atTime(folder, NOW + 14_000, endRun(next, "ended", stopped));
    assert.equal(await atTime(folder, NOW + 15_000, dueTurn(application)), "pack");
    // Try again's turn is told the message as new, as the stopped turn gave no answer.
    const told = await atTime(folder, NOW + 15_000, toldMessages(application));
    assert.deepEqual(told.newMessages, ["Shorten the first answer."]);
  }));

void test("a message sent while the pack turn worked is read by the next one", () =>
  inFolder(async (folder) => {
    const { application, runId } = await setup(folder, "board_only");
    // The turn read the person's messages as it started, at NOW + 7000, before this one.
    await atTime(folder, NOW + 8000, keepMessage(application, "Mention the Lisbon office."));
    await keepPack(folder, runId);
    await atTime(folder, NOW + 9500, endRun(runId, "ended"));
    assert.equal(await atTime(folder, NOW + 10_000, dueTurn(application)), "pack");
  }));

void test("the mail link counts both bytes of each line break before it drops a long body", () => {
  assert.equal(mailtoUrl({ ...DRAFT, body: "a\n".repeat(300) }).bodyOmitted, true);
  const mixed = mailtoUrl({ ...DRAFT, body: "a\rb\r\nc\nd" });
  assert.ok(mixed.url.endsWith("&body=a%0D%0Ab%0D%0Ac%0D%0Ad"));
});

void test("mailtoUrl omits body when long Arabic draft exceeds URL length cap", () => {
  const arabicBody = "مرحبا بفريق العمل ".repeat(40);
  const built = mailtoUrl({
    to: "careers@cedarloom.example",
    subject: "طلب توظيف",
    body: arabicBody,
  });
  assert.equal(built.bodyOmitted, true);
  assert.ok(built.url.startsWith("mailto:careers@cedarloom.example?subject="));
  assert.ok(!built.url.includes("&body="));
  assert.ok(built.url.length <= 2000);
});

void test("mailtoUrl says when a long subject is not in the address either", () => {
  const to = "jobs@imaginary.example";
  const built = mailtoUrl({ to, subject: "応".repeat(250), body: "Hello" });
  assert.deepEqual(built, { url: `mailto:${to}`, bodyOmitted: true, subjectOmitted: true });
});

/** Puts a folder in the place of `file` once its new text waits beside it, so the last step fails. */
async function blockOnceStaged(dir: string, file: string, saving: Promise<unknown>) {
  let over = false;
  const ends = () => void (over = true);
  saving.then(ends, ends);
  while (!readdirSync(dir).some((name) => name.startsWith(`${file}.`))) {
    assert.ok(!over, "the save ended before its text was written");
    await setImmediate();
  }
  mkdirSync(join(dir, file));
}

/** Fails the last step of `save`, then tries again, as the agent does after an error. */
async function savesAfterFailure(
  kind: "board_only" | "email",
  file: string,
  save: (folder: string, runId: number) => Effect.Effect<unknown, unknown, SqlClient.SqlClient>,
) {
  await inFolder(async (folder) => {
    const { application, runId } = await setup(folder, kind);
    const dir = join(folder, (await atTime(folder, NOW, applicationFolder(application))) ?? "");
    const saving = atTime(folder, NOW + 9000, save(folder, runId));
    const refused = assert.rejects(saving);
    await blockOnceStaged(dir, file, saving);
    await refused;
    assert.equal(await atTime(folder, NOW + 9000, statusOf(application)), "in_progress");
    const due = kind === "email" ? "email" : "pack";
    assert.equal(await atTime(folder, NOW + 9000, dueTurn(application)), due);
    assert.deepEqual(
      readdirSync(dir).filter((name) => name.startsWith(`${file}.`)),
      [],
      "the text that waited is gone",
    );
    rmdirSync(join(dir, file));
    await atTime(folder, NOW + 10_000, save(folder, runId));
    assert.equal(await atTime(folder, NOW + 10_000, statusOf(application)), "ready");
    assert.ok((await stat(join(dir, file))).isFile());
  });
}

void test("a pack whose file could not be put in its place leaves nothing ready, and a retry keeps it", () =>
  savesAfterFailure("board_only", "pack.json", (folder, runId) =>
    preparePack(folder, runId, PACK),
  ));

void test("an email draft whose file could not be put in its place leaves nothing ready, and a retry keeps it", () =>
  savesAfterFailure("email", "email.json", (folder, runId) =>
    keepEmailDraft(folder, runId, DRAFT),
  ));

void test("preparePack refuses symlinks planted at pack.json", async () => {
  await inFolder(async (folder) => {
    const { application, runId } = await setup(folder, "board_only");
    const dir = await atTime(folder, NOW + 8000, applicationFolder(application));
    const outside = join(folder, "outside.txt");
    await writeFile(outside, "keep-me", "utf8");
    await symlink(outside, join(folder, dir ?? "", "pack.json"));

    const failed = await failure(
      folder,
      preparePack(folder, runId, { answers: [], note: "Should refuse symlink" }),
    );
    assert.equal(failed instanceof UnsafePath, true);
    assert.equal(await readFile(outside, "utf8"), "keep-me");
  });
});

void test("pack and email refuse wrong route, unapproved CV, and ended runs", async () => {
  await inFolder(async (folder) => {
    const board = await setup(folder, "board_only");
    const wrongForEmail = await failure(
      folder,
      keepEmailDraft(folder, board.runId, {
        to: "careers@cedarloom.example",
        subject: "Hello",
        body: "Body",
      }),
    );
    assert.equal(wrongForEmail instanceof WrongRoute, true);

    const unapproved = await setup(folder, "board_only", false);
    const noCv = await failure(
      folder,
      preparePack(folder, unapproved.runId, { answers: [], note: "Ready." }),
    );
    assert.equal(noCv instanceof CvNotApproved, true);

    await atTime(folder, NOW + 9000, endRun(board.runId, "ended"));
    const ended = await failure(
      folder,
      preparePack(folder, board.runId, { answers: [], note: "Late." }),
    );
    assert.equal(ended instanceof RunEnded, true);

    const email = await setup(folder, "email");
    await atTime(folder, NOW + 9000, endRun(email.runId, "ended"));
    const late = await failure(folder, keepEmailDraft(folder, email.runId, DRAFT));
    assert.equal(late instanceof RunEnded, true);
  });
});

void test("EmailDraftInput and mailtoUrl refuse header injection and non-email recipients", () => {
  const decodeEmail = Schema.decodeUnknownSync(EmailDraftInput);
  const badDrafts = [
    { to: "careers@cedarloom.example?bcc=evil@attacker.example", subject: "Hi", body: "Body" },
    { to: "careers@cedarloom.example", subject: "Hi\r\nBcc: evil@attacker.example", body: "Body" },
    { to: "jobs#team@cedarloom.example", subject: "Hi", body: "Body" },
    { to: "a%3Fbcc%3Devil@cedarloom.example", subject: "Hi", body: "Body" },
    { to: "hr\u202e@cedarloom.example", subject: "Hi", body: "Body" },
    { to: "careers@cedarloom.example", subject: "Hi\u2028Next", body: "Body" },
    { to: "careers@cedarloom.example", subject: "Hi", body: "Hello\x00world" },
  ];
  for (const draft of badDrafts) assert.throws(() => decodeEmail(draft));
  assert.throws(
    () => mailtoUrl({ to: "javascript:alert(1)", subject: "Hi", body: "Body" }),
    InvalidEmailDraft,
  );
  assert.throws(
    () => mailtoUrl({ to: "a@b.example, c@d.example", subject: "Hi", body: "Body" }),
    InvalidEmailDraft,
  );
  const decodePack = Schema.decodeUnknownSync(PackInput);
  assert.deepEqual(decodePack({ answers: [], note: "Ready" }), { answers: [], note: "Ready" });
});
