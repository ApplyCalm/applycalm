import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { listCvs } from "@applycalm/core/cvs";
import { removeFilesSync, writePrivateFileSync } from "@applycalm/core/private-file";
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

export const saveApproval = (folder: string, messages: i18n, approval: Approval, pdf: Uint8Array) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const { application, kept, printed, card } = approval;
    const docx = printed.language === "ar" ? cvDocx(printed) : undefined;
    const record = Buffer.from(`${JSON.stringify({ printed, card }, null, 2)}\n`);
    // Rollback may only remove files this approval created, even if a write failed partway.
    const written: string[] = [];
    const write = (file: string, bytes: Uint8Array) =>
      writePrivateFileSync(file, bytes, "wx", () => written.push(file));
    const undo = Effect.sync(() => removeFilesSync(written.splice(0)));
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
