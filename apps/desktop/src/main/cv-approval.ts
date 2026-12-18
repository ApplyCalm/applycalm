import { randomUUID } from "node:crypto";
import {
  type BigIntStats,
  closeSync,
  fstatSync,
  lstatSync,
  openSync,
  realpathSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { listCvs } from "@applycalm/core/cvs";
import { PRIVATE_FILE_MODE, removeFilesSync } from "@applycalm/core/private-file";
import { listEntries, loadProfile } from "@applycalm/core/profile";
import { approveTailoring, NoTailoringWaiting, waitingTailoring } from "@applycalm/core/tailor";
import { cvDocx } from "@applycalm/resume-engine/docx";
import type { PrintableCv } from "@applycalm/resume-engine/print";
import { Effect, Scheduler } from "effect";
import { SqlClient } from "effect/sql";
import type { i18n } from "i18next";
import type { TailoredCv } from "../shared/job.ts";
import { cvWords } from "./cv-printable.ts";
import { folderOf, SAVED, SAVED_PDF } from "./cv-saved.ts";
import { tailoredCard, tailoredPrint } from "./cv-tailored.ts";

interface Approval {
  readonly application: number;
  readonly kept: readonly number[];
  readonly entryIds: readonly number[];
  readonly printed: PrintableCv;
  readonly card: TailoredCv;
}

const readSource = (id: number, messages: i18n) =>
  Effect.gen(function* () {
    const cv = (yield* listCvs).find((found) => found.id === id);
    if (cv === undefined) return yield* Effect.die(new Error(`No CV ${id} to tailor.`));
    const [profile, entries] = [yield* loadProfile, yield* listEntries];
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

export const toApprove = (application: number, kept: readonly number[], messages: i18n) =>
  Effect.gen(function* () {
    const waiting = yield* waitingTailoring(application);
    if (waiting === undefined) return yield* new NoTailoringWaiting({ id: application });
    const source = yield* sourceOf(waiting.cv, messages);
    const printed = tailoredPrint(source, waiting.patches, kept);
    const card = tailoredCard(source, waiting.patches);
    return { application, kept, entryIds: source.cv.entryIds, printed, card };
  });

function sameFile(file: string, opened: BigIntStats) {
  const now = lstatSync(file, { bigint: true, throwIfNoEntry: false });
  return now?.isFile() && now.dev === opened.dev && now.ino === opened.ino;
}

export function approvalFiles(folder: string) {
  const root = realpathSync(folder);
  const written = new Map<string, BigIntStats>();
  const inside = (file: string) => {
    const dir = dirname(resolve(file));
    return (
      dirname(dir) === resolve(folder, "applications") &&
      realpathSync(dir) === join(root, "applications", basename(dir))
    );
  };
  const write = (file: string, bytes: Uint8Array) => {
    if (!inside(file))
      throw new Error("The application folder is a link or outside the workspace.");
    const old = lstatSync(file, { throwIfNoEntry: false });
    if (old && !old.isFile()) throw new Error("The CV file is a link or special file.");
    // A crash can leave a regular file without an approval. Replace it without opening it.
    const temp = `${file}.${randomUUID()}.tmp`;
    const fd = openSync(temp, "wx", PRIVATE_FILE_MODE);
    try {
      const opened = fstatSync(fd, { bigint: true });
      written.set(temp, opened);
      writeFileSync(fd, bytes);
      if (!inside(file) || !sameFile(temp, opened)) throw new Error("The CV file moved.");
      renameSync(temp, file);
      written.delete(temp);
      written.set(file, opened);
    } finally {
      closeSync(fd);
    }
  };
  const undo = () => {
    const ours = [...written].filter(([file, opened]) => inside(file) && sameFile(file, opened));
    removeFilesSync(ours.map(([file]) => file));
    written.clear();
  };
  return { write, undo };
}

export const saveApproval = (folder: string, messages: i18n, approval: Approval, pdf: Uint8Array) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const { application, kept, printed, card } = approval;
    const docx = printed.language === "ar" ? cvDocx(printed) : undefined;
    const record = Buffer.from(`${JSON.stringify({ printed, card }, null, 2)}\n`);
    // Rollback may only remove files this approval created, even if a write failed partway.
    const files = approvalFiles(folder);
    const { write } = files;
    const undo = Effect.sync(files.undo);
    const saving = Effect.gen(function* () {
      // A profile save can finish while Chromium prints. Reject the old copy before writing it.
      const current = yield* toApprove(application, kept, messages);
      if (!isDeepStrictEqual(current, approval))
        yield* Effect.fail(new Error("The CV changed while printing."));
      const at = yield* folderOf(folder, application);
      yield* approveTailoring(application, kept, SAVED_PDF);
      write(join(at, SAVED_PDF), pdf);
      if (docx !== undefined) write(join(at, "resume.docx"), docx);
      write(join(at, SAVED), record);
    });
    // A second connection in this process cannot wait for a writer that yielded to it.
    yield* sql.withTransaction(saving.pipe(Effect.onError(() => undo))).pipe(
      Effect.onError(() => undo),
      Effect.uninterruptible,
      Effect.provideService(Scheduler.PreventSchedulerYield, true),
    );
  });
