// What a phone the person allowed does with their own CVs (ARCHITECTURE §8). A change names the mark
// of the CV the phone showed, which is compared in the transaction that saves it.
import {
  originalBytes,
  originalOf,
  sendOriginal,
  sweepOriginals,
} from "@applycalm/core/cv-originals";
import { cvSeen } from "@applycalm/core/cv-seen";
import { usersOfCv } from "@applycalm/core/cvs";
import { listKin } from "@applycalm/core/forks";
import type { CvChange, CvPicture, PhoneCv } from "@applycalm/core/phone-link/cvs";
import { CvPageAsked } from "@applycalm/core/phone-link/job";
import { removeCv } from "@applycalm/core/remove-cv";
import { Effect, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { CvEditInputSchema, CvIdSchema, CvMarkSchema, CvSentInputSchema } from "../shared/cvs.ts";
import { listListedApplications } from "./applications-view.ts";
import { type Asker, checkStill, queueOf } from "./asker.ts";
import { cvToEdit, saveCvEdit } from "./cv-edit.ts";
import { type Makes, wordsOn } from "./cv-page.ts";
import type { CvsSources } from "./cvs-view.ts";
import { pageDrawings } from "./one-at-a-time.ts";
import { phoneList } from "./phone-list.ts";

/** What each call takes, with the limits of the desktop's own forms. */
export const PhoneCvInputs = {
  open: CvIdSchema,
  picture: Schema.Struct({ ...CvSentInputSchema.fields, page: CvPageAsked.fields.page }),
  save: CvEditInputSchema,
  send: Schema.Struct({ ...CvSentInputSchema.fields, mark: CvMarkSchema }),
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

async function open(sources: CvsSources, id: string, asker: Asker): Promise<PhoneCv | null> {
  const { workspace, folder } = sources;
  const read = await workspace(readWhole(id, sources));
  const { file, bytes } = await workspace(withBytes(folder, read?.file));
  checkStill(asker);
  if (read === null || file === undefined) return read && read.form;
  const { name, kind, hasText, goes } = file;
  // The mark covers a file that can't be read now, and removing the CV removes it, so it is named.
  const unread = bytes === undefined ? { unread: true as const } : {};
  return { ...read.form, file: { name, kind, hasText, goes, ...unread } };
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
const changed = <E>(
  { id, mark: shown }: Input<"remove">,
  asker: Asker,
  change: Effect.Effect<CvChange, E, SqlClient.SqlClient>,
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

/** Removes the CV, then its own file, as the CVs page does. */
async function remove(
  { workspace, folder, failed }: CvsSources,
  input: Input<"remove">,
  asker: Asker,
): Promise<CvChange> {
  const removing = Effect.as(removeCv(Number(input.id)), "done" as const);
  const end = await workspace(
    changed(input, asker, removing).pipe(Effect.catchTag("CvNotFound", gone)),
  );
  if (end === "done") await workspace(sweepOriginals(folder)).catch(failed);
  return end;
}

/** The calls of a phone on the person's CVs, as cvs-ipc.ts serves them. */
export const phoneCvs = (sources: CvsSources, makes: Makes) => ({
  open: (id: string, asker: Asker) => open(sources, id, asker),
  picture: (asked: Input<"picture">, asker: Asker) =>
    queueOf(pageDrawings, asker).inTurn(() => picture(sources, asked, makes, asker)),
  save: (input: Input<"save">, asker: Asker): Promise<CvChange> =>
    sources.workspace(save(input, asker)),
  send: (input: Input<"send">, asker: Asker): Promise<CvChange> =>
    sources.workspace(send(sources.folder, input, asker)),
  remove: (input: Input<"remove">, asker: Asker) => remove(sources, input, asker),
});
