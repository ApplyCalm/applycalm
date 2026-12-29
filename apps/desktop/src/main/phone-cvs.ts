// What a phone the person allowed does with their own CVs (ARCHITECTURE §8). A change names the mark
// of the CV the phone showed, which is compared in the transaction that saves it.
import {
  keepOriginal,
  type GivenCvFile,
  originalBytes,
  originalOf,
  sendOriginal,
  sweepOriginals,
  withOriginals,
} from "@applycalm/core/cv-originals";
import { cvSeen } from "@applycalm/core/cv-seen";
import { type CvNotFound, usersOfCv } from "@applycalm/core/cvs";
import { listKin } from "@applycalm/core/forks";
import {
  CV_FILE_BYTES_MAX,
  type CvChange,
  type CvFileAnswer,
  type CvPicture,
  type PhoneCv,
} from "@applycalm/core/phone-link/cvs";
import { CvPageAsked } from "@applycalm/core/phone-link/job";
import { removeCv } from "@applycalm/core/remove-cv";
import { Effect, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { CvEditInputSchema, CvIdSchema, CvMarkSchema, CvSentInputSchema } from "../shared/cvs.ts";
import { listListedApplications } from "./applications-view.ts";
import { type Asker, checkStill, queueOf, Refused } from "./asker.ts";
import { cvToEdit, saveCvEdit } from "./cv-edit.ts";
import { kindOf, mayBeCv } from "./cv-files.ts";
import { type Makes, wordsOn } from "./cv-page.ts";
import type { CvsSources } from "./cvs-view.ts";
import { readAttachment } from "./document-reader.ts";
import { cvFileSteps, pageDrawings } from "./one-at-a-time.ts";
import { FileChecks, FilePart, inTime } from "./phone-file.ts";
import { phoneList } from "./phone-list.ts";

/** What each call takes, with the limits of the desktop's own forms. */
export const PhoneCvInputs = {
  open: CvIdSchema,
  picture: Schema.Struct({ ...CvSentInputSchema.fields, page: CvPageAsked.fields.page }),
  save: CvEditInputSchema,
  send: Schema.Struct({ ...CvSentInputSchema.fields, mark: CvMarkSchema }),
  give: FilePart,
  remove: Schema.Struct({ id: CvIdSchema, mark: CvMarkSchema }),
};
type Original = Effect.Success<ReturnType<typeof originalOf>>;
type Input<Call extends keyof typeof PhoneCvInputs> = (typeof PhoneCvInputs)[Call]["Type"];

/** `file` of the person's, and its bytes while they are still the ones they gave. */
const withBytes = (folder: string, file: Original) =>
  Effect.map(file === undefined ? Effect.succeed(null) : originalBytes(folder, file), (bytes) => ({
    file,
    bytes: bytes ?? undefined,
  }));

/** The person's own file of CV `id`. */
const ownOf = (folder: string, id: number) =>
  Effect.flatMap(originalOf(id), (file) => withBytes(folder, file));

/** Reads all of `reading` at one moment. */
export const atOnce = <A, E, R>(reading: Effect.Effect<A, E, R>) =>
  Effect.flatMap(SqlClient.SqlClient, (sql) =>
    sql.withTransaction(reading).pipe(Effect.provideService(SqlClient.BeginTransaction, "BEGIN")),
  );

/** CV `id` as it is saved with the person's own file, which its mark covers too. */
const readCv = (id: string, { messages }: CvsSources) =>
  atOnce(
    Effect.gen(function* () {
      const cv = yield* cvToEdit(id, messages);
      return cv && { cv, file: yield* originalOf(Number(id)) };
    }),
  );

/** As `readCv`, with the applications that used it. */
const readWhole = (id: string, sources: CvsSources) =>
  atOnce(
    Effect.gen(function* () {
      const saved = yield* readCv(id, sources);
      if (saved === null) return null;
      const { printable: _printable, ...form } = saved.cv;
      const users = yield* usersOfCv(Number(id));
      const used = (yield* listListedApplications).filter((one) => users.has(Number(one.id)));
      const usedBy = phoneList(used, yield* listKin, { after: null });
      return { form: { ...form, usedBy }, file: saved.file };
    }),
  );

interface WithChecks extends CvsSources {
  readonly checks: FileChecks;
}

/** The CV, once no file of that phone's for it is being checked, so what the phone reads is final. */
async function open(sources: WithChecks, id: string, asker: Asker): Promise<PhoneCv | null> {
  const { workspace, folder, checks } = sources;
  await checks.settled({ id, phone: asker.phone });
  const read = await workspace(readWhole(id, sources));
  const { file, bytes } = await workspace(withBytes(folder, read?.file));
  checkStill(asker);
  if (read === null || file === undefined) return read && read.form;
  const { name, kind, hasText, goes, digest } = file;
  // The mark covers a file that can't be read now, and removing the CV removes it, so it is named.
  const unread = bytes === undefined ? { unread: true as const } : {};
  return { ...read.form, file: { name, kind, hasText, goes, digest, ...unread } };
}

/** Page `page` of the CV's own file, or of the PDF ApplyCalm prints of it. */
async function picture(
  sources: CvsSources,
  { id, own, page }: Input<"picture">,
  { print, draw }: Makes,
  asker: Asker,
): Promise<CvPicture> {
  const { workspace, folder, faces, drawing } = sources;
  const read = await workspace(readCv(id, sources));
  if (read === null) return "gone";
  const { cv } = read;
  const { file, bytes } = await workspace(withBytes(folder, read.file));
  const given = file?.kind === "pdf" ? bytes : undefined;
  const pdf = own ? given : await print(cv.printable, await faces());
  if (pdf === undefined) return "noPicture";
  const drawn = await draw({ files: drawing, pdf, page });
  // The person can remove the phone that asked while the page is drawn.
  checkStill(asker);
  if (drawn === "unreadable") return "noPicture";
  if (drawn === "noPage") return drawn;
  return { ...drawn, text: wordsOn(drawn, cv.printable, own), mark: cv.mark };
}

/**
 * Runs `change` on the CV when it is still as the phone showed it. An entry that left the CVs since
 * is a change too, as the phone still offers it.
 */
const changed = <E, A = never>(
  { id, mark: shown }: Input<"remove">,
  asker: Asker,
  change: Effect.Effect<CvChange | A, E, SqlClient.SqlClient>,
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const changing = Effect.gen(function* () {
      yield* Effect.sync(() => checkStill(asker));
      return (yield* cvSeen(Number(id))) === shown ? yield* change : ("changedSince" as const);
    });
    return yield* sql.withTransaction(changing);
  });

const since = () => Effect.succeed("changedSince" as const);
const gone = () => Effect.succeed("gone" as const);
const orGone = <A, E, R>(doing: Effect.Effect<A, E | CvNotFound, R>) =>
  Effect.catchTag(doing, "CvNotFound", gone);

const save = (input: Input<"save">, asker: Asker) =>
  changed(input, asker, saveCvEdit(input)).pipe(
    Effect.catchTags({ CvNotFound: gone, EntryKeptOut: since, EntryNotFound: since }),
  );

/** Lets the person's own file go, or not. One that is not there any more cannot go. */
const send = (folder: string, input: Input<"send">, asker: Asker) =>
  Effect.gen(function* () {
    const cv = Number(input.id);
    const { file, bytes } = yield* ownOf(folder, cv);
    const there = input.own ? bytes !== undefined : file !== undefined;
    const choice = there ? Effect.as(sendOriginal(cv, input.own), "done" as const) : since();
    return yield* changed(input, asker, choice);
  }).pipe(Effect.catchTag("CvNotFound", gone));

/**
 * The file as the CV keeps it, or why it is turned away. It comes from outside this computer, so it is
 * read apart from the app, with a limit on its time and on what it unpacks to.
 */
async function readSent(
  name: string,
  bytes: Uint8Array,
  over: AbortSignal,
): Promise<GivenCvFile | "tooBig" | "notCv" | "unopened"> {
  const kind = kindOf(bytes);
  if (kind === undefined) return "notCv";
  const read = await readAttachment(kind, bytes, over);
  const reason = "reason" in read ? read.reason : undefined;
  if (reason === "expanded") return "tooBig";
  return reason === "unreadable" ? "unopened" : { name, kind, bytes, hasText: reason !== "noText" };
}

/**
 * Takes one part of a file for the CV, and keeps the file as the CV's own once all of it is here.
 * What can be told from the first part is told then, so that no large file is sent for nothing.
 */
async function give(
  { workspace, folder, checks }: WithChecks,
  part: Input<"give">,
  asker: Asker,
): Promise<CvFileAnswer> {
  const { parts } = asker;
  if (parts === undefined) throw new Refused("Only a phone sends a file in parts.");
  checkStill(asker);
  const cv = Number(part.id);
  // Nothing may wait before the part is taken, or two of them could change places.
  const refuses = part.size > CV_FILE_BYTES_MAX ? "tooBig" : mayBeCv(part.bytes) ? null : "notCv";
  if (part.from === 0 && refuses !== null) {
    parts.drop();
    return refuses;
  }
  const whole = parts.take(part);
  if (whole === "apart") return whole;
  if (whole === "more") {
    if (part.from > 0) return whole;
    const { held } = parts;
    let goesOn = false;
    try {
      const now = await workspace(orGone(changed(part, asker, Effect.succeed(whole))));
      goesOn = now === whole;
      return now;
    } finally {
      // Another file can have begun meanwhile, and stays.
      if (!goesOn) parts.drop(held);
    }
  }
  return checks.during({ id: part.id, phone: asker.phone }, async () => {
    const given = await inTime((over) => readSent(part.name, whole, over));
    if (typeof given === "string") return given;
    const keeping = Effect.as(keepOriginal(folder, cv, given), "done" as const);
    return cvFileSteps.inTurn(() =>
      workspace(orGone(withOriginals(folder, changed(part, asker, keeping)))),
    );
  });
}

/** Removes the CV, then its own file, as the CVs page does. */
async function remove(
  { workspace, folder, failed }: CvsSources,
  input: Input<"remove">,
  asker: Asker,
): Promise<CvChange> {
  const removing = Effect.as(removeCv(Number(input.id)), "done" as const);
  return cvFileSteps.inTurn(async () => {
    const end = await workspace(
      changed(input, asker, removing).pipe(Effect.catchTag("CvNotFound", gone)),
    );
    if (end === "done") await workspace(sweepOriginals(folder)).catch(failed);
    return end;
  });
}

/** The calls of a phone on the person's CVs, as cvs-ipc.ts serves them. */
export function phoneCvs(sources: CvsSources, makes: Makes) {
  const withChecks = { ...sources, checks: new FileChecks() };
  return {
    open: (id: string, asker: Asker) => open(withChecks, id, asker),
    picture: (asked: Input<"picture">, asker: Asker) =>
      queueOf(pageDrawings, asker).inTurn(() => picture(sources, asked, makes, asker)),
    save: (input: Input<"save">, asker: Asker): Promise<CvChange> =>
      sources.workspace(save(input, asker)),
    send: (input: Input<"send">, asker: Asker): Promise<CvChange> =>
      sources.workspace(send(sources.folder, input, asker)),
    give: (part: Input<"give">, asker: Asker) => give(withChecks, part, asker),
    remove: (input: Input<"remove">, asker: Asker) => remove(sources, input, asker),
  };
}
