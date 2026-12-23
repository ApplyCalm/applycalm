import { createHash, randomUUID } from "node:crypto";
import {
  type BigIntStats,
  closeSync,
  fstatSync,
  fsyncSync,
  lstatSync,
  openSync,
  realpathSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { PRIVATE_FILE_MODE, removeFilesSync } from "@applycalm/core/private-file";
import { loadProfile } from "@applycalm/core/profile";
import {
  approveTailoring,
  cvForTailoring,
  NoTailoringWaiting,
  waitingTailoring,
} from "@applycalm/core/tailor";
import { cvDocx } from "@applycalm/resume-engine/docx";
import type { BoundPatch } from "@applycalm/resume-engine/patches";
import type { PrintableCv } from "@applycalm/resume-engine/print";
import { Effect, Scheduler } from "effect";
import { SqlClient } from "effect/sql";
import type { i18n } from "i18next";
import type { TailoredCv } from "../shared/tailored-cv.ts";
import { languageOfTag } from "../shared/languages.ts";
import { cvWords, printableCv } from "./cv-printable.ts";
import { folderOf, SAVED, SAVED_PDF } from "./cv-saved.ts";
import { type CvSource, tailoredCard, tailoredPrint } from "./cv-tailored.ts";
import { isLoop, isMissing, isNotFolder } from "./file-errors.ts";

interface Approval {
  readonly application: number;
  readonly revision: string;
  readonly kept: readonly number[];
  readonly entryIds: readonly number[];
  readonly printed: PrintableCv;
  readonly card: TailoredCv;
}

const readSource = (id: number, messages: i18n) =>
  Effect.gen(function* () {
    const { cv, entries } = yield* cvForTailoring(id);
    const profile = yield* loadProfile;
    return { cv, profile, entries, words: cvWords(messages, cv.language) };
  });

// One save can remove an entry from the CV and give it private wording.
// A plain BEGIN keeps both reads together without blocking a writer.
export const sourceOf = (id: number, messages: i18n) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    return yield* sql
      .withTransaction(readSource(id, messages))
      .pipe(Effect.provideService(SqlClient.BeginTransaction, "BEGIN"));
  });

function reviewOf(source: CvSource, patches: readonly BoundPatch[]) {
  const { cv, profile, entries, words } = source;
  const card = tailoredCard(source, patches);
  // The card omits contact details and the person can turn off any proposed change.
  // Include the original print so the revision covers both.
  const original = printableCv(cv, profile, entries, words);
  const content = JSON.stringify([cv.id, cv.entryIds, original, patches, card]);
  return { card, revision: createHash("sha256").update(content).digest("hex") };
}

// The sidebar loads all active jobs together. Withhold only the invalid card so the other
// jobs still load and a previous card cannot stay on screen after an exclusion.
export const waitingCard = (cv: number, patches: readonly BoundPatch[], messages: i18n) =>
  sourceOf(cv, messages).pipe(
    Effect.map((source) => {
      const { card, revision } = reviewOf(source, patches);
      return { ...card, revision };
    }),
    Effect.catchTag("EntryKeptOut", () => Effect.succeed(null)),
  );

export class CvChanged extends Error {
  constructor() {
    super("The CV changed since review.");
  }
}

export const toApprove = (
  application: number,
  kept: readonly number[],
  messages: i18n,
  reviewed?: string,
) =>
  Effect.gen(function* () {
    const waiting = yield* waitingTailoring(application);
    if (waiting === undefined) return yield* new NoTailoringWaiting({ id: application });
    const source = yield* sourceOf(waiting.cv, messages);
    const { card, revision } = reviewOf(source, waiting.patches);
    if (reviewed !== undefined && revision !== reviewed) return yield* Effect.fail(new CvChanged());
    const printed = tailoredPrint(source, waiting.patches, kept);
    return { application, kept, entryIds: source.cv.entryIds, printed, card, revision };
  });

function sameFile(file: string, opened: BigIntStats) {
  const now = lstatSync(file, { bigint: true, throwIfNoEntry: false });
  return now?.isFile() && now.dev === opened.dev && now.ino === opened.ino;
}

/** Tells whether a file is in an application's own folder in `folder`, with no link on the way. */
export function applicationPaths(folder: string) {
  const root = realpathSync(folder);
  return (file: string) => {
    const dir = dirname(resolve(file));
    if (dirname(dir) !== resolve(folder, "applications")) return false;
    try {
      return realpathSync(dir) === join(root, "applications", basename(dir));
    } catch (error) {
      // Rollback cannot identify our files through a missing folder or a broken link.
      if (isMissing(error) || isNotFolder(error) || isLoop(error)) return false;
      throw error;
    }
  };
}

/** Keeps the names in `dir` over a lost power. Windows opens no folder and keeps them by itself. */
function syncFolder(dir: string) {
  if (process.platform === "win32") return;
  const fd = openSync(dir, "r");
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

interface Previous {
  readonly backup: string;
  readonly original: BigIntStats;
}

export function approvalFiles(folder: string) {
  const inside = applicationPaths(folder);
  const written = new Map<string, BigIntStats>();
  const previous = new Map<string, Previous>();
  const ours = (file: string, opened: BigIntStats) => inside(file) && sameFile(file, opened);
  const prepare = (file: string) => {
    if (!inside(file))
      throw new Error("The application folder is missing, linked or outside the workspace.");
    const old = lstatSync(file, { bigint: true, throwIfNoEntry: false });
    if (old && !old.isFile()) throw new Error("The CV file is a link or special file.");
    return (bytes: Uint8Array) => put(file, bytes, old);
  };
  const put = (file: string, bytes: Uint8Array, old: BigIntStats | undefined) => {
    if (!inside(file)) throw new Error("The application folder moved.");
    const temp = `${file}.${randomUUID()}.tmp`;
    const fd = openSync(temp, "wx", PRIVATE_FILE_MODE);
    try {
      const opened = fstatSync(fd, { bigint: true });
      written.set(temp, opened);
      // Opening a new file can follow a folder link installed after the first check.
      if (opened.nlink !== 1n || !ours(temp, opened)) throw new Error("The CV file moved.");
      writeFileSync(fd, bytes);
      // The database keeps the approval on the disk itself, so the file must be there before it.
      fsyncSync(fd);
      if (!ours(temp, opened)) throw new Error("The CV file moved.");
      if (old) {
        if (!ours(file, old)) throw new Error("The previous CV file moved.");
        const backup = `${temp}.previous`;
        renameSync(file, backup);
        previous.set(file, { backup, original: old });
      }
      renameSync(temp, file);
      written.delete(temp);
      written.set(file, opened);
    } finally {
      closeSync(fd);
    }
  };
  const undo = () => {
    removeFilesSync(
      [...written].filter(([file, opened]) => ours(file, opened)).map(([file]) => file),
    );
    written.clear();
    for (const [file, { backup, original }] of previous) {
      if (ours(backup, original) && !lstatSync(file, { throwIfNoEntry: false }))
        renameSync(backup, file);
    }
    previous.clear();
  };
  const finish = () =>
    removeFilesSync(
      [...previous.values()]
        .filter(({ backup, original }) => ours(backup, original))
        .map(({ backup }) => backup),
    );
  return { prepare, undo, finish };
}

export const saveApproval = (folder: string, messages: i18n, approval: Approval, pdf: Uint8Array) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const { application, kept, printed, card } = approval;
    const docx = languageOfTag(printed.language) === "ar" ? cvDocx(printed) : undefined;
    const record = Buffer.from(`${JSON.stringify({ printed, card }, null, 2)}\n`);
    // Rollback may only remove files this approval created, even if a write failed partway.
    const files = approvalFiles(folder);
    const undo = Effect.sync(files.undo);
    const saving = Effect.gen(function* () {
      // A profile save can finish while Chromium prints. Reject the old copy before writing it.
      const current = yield* toApprove(application, kept, messages, approval.revision);
      if (!isDeepStrictEqual(current, approval)) yield* Effect.fail(new CvChanged());
      const at = yield* folderOf(folder, application);
      const savePdf = files.prepare(join(at, SAVED_PDF));
      const saveDocx = docx && files.prepare(join(at, "resume.docx"));
      const saveRecord = files.prepare(join(at, SAVED));
      yield* approveTailoring(application, kept, SAVED_PDF);
      savePdf(pdf);
      if (saveDocx && docx) saveDocx(docx);
      saveRecord(record);
      syncFolder(at);
    });
    // A second connection in this process cannot wait for a writer that yielded to it.
    yield* sql.withTransaction(saving.pipe(Effect.onError(() => undo))).pipe(
      Effect.onError(() => undo),
      Effect.andThen(Effect.sync(files.finish)),
      Effect.uninterruptible,
      Effect.provideService(Scheduler.PreventSchedulerYield, true),
    );
  });
