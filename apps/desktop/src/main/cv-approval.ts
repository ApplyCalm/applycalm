import { createHash, randomUUID } from "node:crypto";
import {
  type BigIntStats,
  closeSync,
  fstatSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  realpathSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { MADE_DOCX, OWN_CV_FOLDER, ownCvPath, needsWordCopy } from "@applycalm/core/approved-files";
import { type CvOriginal, originalBytes, originalOf } from "@applycalm/core/cv-originals";
import { PRIVATE_FILE_MODE, removeFilesSync, syncFolder } from "@applycalm/core/private-file";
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
import { cvWords, printableCv } from "./cv-printable.ts";
import { folderOf, SAVED, SAVED_PDF } from "./cv-saved.ts";
import { type CvSource, tailoredCard, tailoredPrint } from "./cv-tailored.ts";
import { isLoop, isMissing, isNotFolder } from "./file-errors.ts";
import type { Workspace } from "./workspace.ts";

/** A CV as the person read it on the card, with the changes they kept. */
interface Reviewed {
  readonly application: number;
  readonly revision: string;
  readonly kept: readonly number[];
  readonly entryIds: readonly number[];
  readonly printed: PrintableCv;
  readonly card: TailoredCv;
  /** The file the person gave for the CV, by its record alone. */
  readonly original: CvOriginal | undefined;
}

interface Approval extends Reviewed {
  /** The person's own file, when it goes to the employer in place of ApplyCalm's PDF. */
  readonly own?: { readonly name: string; readonly bytes: Uint8Array };
}

const readSource = (id: number, messages: i18n) =>
  Effect.gen(function* () {
    const { cv, entries } = yield* cvForTailoring(id);
    const profile = yield* loadProfile;
    const original = yield* originalOf(cv.id);
    return { cv, profile, entries, words: cvWords(messages, cv.language), original };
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

interface Source extends CvSource {
  readonly original: CvOriginal | undefined;
}

function reviewOf(source: Source, patches: readonly BoundPatch[]) {
  const { cv, profile, entries, words, original: given } = source;
  const card = tailoredCard(source, patches);
  // The card omits contact details and the person can turn off any proposed change.
  // Include the original print so the revision covers both.
  const original = printableCv(cv, profile, entries, words);
  // The person chooses between their file and the print, so another file is another review.
  const file = given && [given.file, given.digest];
  const content = JSON.stringify([cv.id, cv.entryIds, original, patches, card, file]);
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
    const { cv, original } = source;
    return { application, kept, entryIds: cv.entryIds, printed, card, revision, original };
  });

/** Where the workspace keeps its files, and what reads its database. */
interface Place {
  readonly workspace: Workspace;
  readonly folder: string;
}

/**
 * The approval of `reviewed` that sends the person's own file, read as they gave it. A file that is
 * gone, or is another than they gave, is a change since they read the card.
 */
export async function withOwnFile(
  { workspace, folder }: Place,
  reviewed: Reviewed,
): Promise<Approval> {
  const { kept, original } = reviewed;
  if (kept.length > 0) throw new Error("The person's own file has none of the changes they kept.");
  const bytes = original && (await workspace(originalBytes(folder, original)));
  if (!original || !bytes) throw new CvChanged();
  return { ...reviewed, own: { name: original.file, bytes } };
}

export function sameFile(file: string, opened: BigIntStats) {
  const now = lstatSync(file, { bigint: true, throwIfNoEntry: false });
  return now?.isFile() && now.dev === opened.dev && now.ino === opened.ino;
}

/**
 * Tells whether a file is in an application's own folder in `folder`, or in the folder there of the
 * person's own file, with no link on the way.
 */
export function applicationPaths(folder: string) {
  const root = realpathSync(folder);
  return (file: string) => {
    const dir = dirname(resolve(file));
    const at = basename(dir) === OWN_CV_FOLDER ? dirname(dir) : dir;
    if (dirname(at) !== resolve(folder, "applications")) return false;
    try {
      return realpathSync(dir) === join(root, relative(resolve(folder), dir));
    } catch (error) {
      // Rollback cannot identify our files through a missing folder or a broken link.
      if (isMissing(error) || isNotFolder(error) || isLoop(error)) return false;
      throw error;
    }
  };
}

interface Previous {
  readonly backup: string;
  readonly original: BigIntStats;
}

type Ours = (file: string, opened: BigIntStats) => boolean | undefined;

function bringBack(previous: ReadonlyMap<string, Previous>, ours: Ours) {
  for (const [file, { backup, original }] of previous) {
    if (ours(backup, original) && !lstatSync(file, { throwIfNoEntry: false }))
      renameSync(backup, file);
  }
}

// Approval events stay in the application history when a fork brings back another CV.
// Number each save inside its transaction so recovery can tell which replacements committed.
export const approvalsOf = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    return yield* sql<{ file: string }>`
      SELECT json_extract(e.value, '$.file') AS file
      FROM agent_runs r JOIN json_each(r.events_json) e
      WHERE r.application_id = ${id} AND json_extract(e.value, '$.kind') = 'tailorApproved'
      ORDER BY r.id, e.key
    `;
  });

export function approvalFiles(folder: string, number = 1) {
  const tempName = (file: string) => `${file}.${number}.${randomUUID()}.tmp`;
  const inside = applicationPaths(folder);
  const written = new Map<string, BigIntStats>();
  const previous = new Map<string, Previous>();
  const ours: Ours = (file, opened) => inside(file) && sameFile(file, opened);
  const prepare = (file: string) => {
    if (!inside(file))
      throw new Error("The application folder is missing, linked or outside the workspace.");
    const old = lstatSync(file, { bigint: true, throwIfNoEntry: false });
    if (old && !old.isFile()) throw new Error("The CV file is a link or special file.");
    return (bytes: Uint8Array) => put(file, bytes, old);
  };
  const put = (file: string, bytes: Uint8Array, old: BigIntStats | undefined) => {
    if (!inside(file)) throw new Error("The application folder moved.");
    const temp = tempName(file);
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
  /** Sets `file` aside with nothing in its place, once it is there. */
  const clear = (file: string) => {
    const old = lstatSync(file, { bigint: true, throwIfNoEntry: false });
    if (!old?.isFile() || !ours(file, old)) return;
    const backup = `${tempName(file)}.previous`;
    renameSync(file, backup);
    previous.set(file, { backup, original: old });
  };
  const undo = () => {
    removeFilesSync(
      [...written].filter(([file, opened]) => ours(file, opened)).map(([file]) => file),
    );
    written.clear();
    bringBack(previous, ours);
    previous.clear();
  };
  const finish = () =>
    removeFilesSync(
      [...previous.values()]
        .filter(({ backup, original }) => ours(backup, original))
        .map(({ backup }) => backup),
    );
  return { prepare, clear, undo, finish };
}

type ApprovalFiles = ReturnType<typeof approvalFiles>;

/** The names in `dir`, or none when there is no such folder. */
export const namesIn = (dir: string): string[] =>
  lstatSync(dir, { throwIfNoEntry: false })?.isDirectory() ? readdirSync(dir) : [];

/**
 * Sets aside each CV file in the folder `at` that this approval does not send or make, as one an
 * approval cut off before left. The agent may attach any file it finds there.
 */
function clearOthers(files: ApprovalFiles, at: string, own: string | undefined, word: boolean) {
  const dir = join(at, OWN_CV_FOLDER);
  const others = namesIn(dir).filter((name) => /\.(?:pdf|docx)$/u.test(name) && name !== own);
  for (const name of others) files.clear(join(dir, name));
  if (!word) files.clear(join(at, MADE_DOCX));
}

/** The person's own file as the approval of the application whose folder is `at` writes it. */
function ownFile(files: ApprovalFiles, at: string, { own }: Approval) {
  if (own === undefined) return undefined;
  const dir = join(at, OWN_CV_FOLDER);
  if (!lstatSync(dir, { throwIfNoEntry: false })) mkdirSync(dir, { mode: 0o700 });
  const save = files.prepare(join(dir, own.name));
  return () => {
    save(own.bytes);
    syncFolder(dir);
  };
}

/** Whether an approval makes a Word copy: beside the person's `own` file, or for its language. */
export const makesWord = (language: string, own: boolean): boolean =>
  own || needsWordCopy(language);

export const saveApproval = (folder: string, messages: i18n, approval: Approval, pdf: Uint8Array) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const { own, ...reviewed } = approval;
    const { application, kept, printed, card } = reviewed;
    // A form that doesn't take the type of the person's file gets one of ApplyCalm's two.
    const word = makesWord(printed.language, own !== undefined);
    const docx = word ? cvDocx(printed) : undefined;
    const record = Buffer.from(`${JSON.stringify({ printed, card }, null, 2)}\n`);
    // Rollback may only remove files this approval created, even if a write failed partway.
    let staged: ApprovalFiles | undefined;
    const undo = Effect.sync(() => staged?.undo());
    const saving = Effect.gen(function* () {
      // A profile save can finish while Chromium prints. Reject the old copy before writing it.
      const current = yield* toApprove(application, kept, messages, approval.revision);
      if (!isDeepStrictEqual(current, reviewed)) yield* Effect.fail(new CvChanged());
      const at = yield* folderOf(folder, application);
      const files = approvalFiles(folder, (yield* approvalsOf(application)).length + 1);
      staged = files;
      // First, since it refuses a folder that is a link before anything is made or moved there.
      const savePdf = files.prepare(join(at, SAVED_PDF));
      const saveDocx = docx && files.prepare(join(at, MADE_DOCX));
      const saveRecord = files.prepare(join(at, SAVED));
      clearOthers(files, at, own?.name, word);
      const saveOwn = ownFile(files, at, approval);
      yield* approveTailoring(application, kept, own ? ownCvPath(own.name) : SAVED_PDF);
      saveOwn?.();
      savePdf(pdf);
      if (saveDocx && docx) saveDocx(docx);
      saveRecord(record);
      syncFolder(at);
    });
    // A second connection in this process cannot wait for a writer that yielded to it.
    yield* sql.withTransaction(saving.pipe(Effect.onError(() => undo))).pipe(
      Effect.onError(() => undo),
      Effect.andThen(Effect.sync(() => staged?.finish())),
      Effect.uninterruptible,
      Effect.provideService(Scheduler.PreventSchedulerYield, true),
    );
  });
