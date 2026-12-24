// The attachments of a message or an answer, between the page and the store: what the page sent
// with files is kept or refused whole, and the page is given a picture of its own application to
// draw in the feed. Neither names a file's path (PROGRESS, Questions 68).
import {
  answerWithFiles,
  beforeDocuments,
  keepPictures,
  PictureRefused,
  type SentAttachment,
  shownPicture,
} from "@applycalm/core/attachments";
import { formPictureBytes } from "@applycalm/core/form-pictures";
import { Effect } from "effect";
import type {
  FormPictureAsk,
  PictureAsk,
  PicturedAnswer,
  PicturedMessage,
  PicturesAnswer,
  SentFiles,
} from "../shared/job-pictures.ts";
import type { Workspace } from "./workspace.ts";
import { readAttachment } from "./document-reader.ts";

/** What refused an attachment is the person's to read, so it comes back as its reason. */
const refusedAs = ({ reason, picture }: PictureRefused) =>
  Effect.succeed<PicturesAnswer>({
    kept: false,
    reason,
    ...(picture === undefined ? {} : { picture }),
  });

type Read = { readonly files: readonly SentAttachment[] } | PicturesAnswer;

/** Reads the text of each document of `pictures` for application `id`, or says what refused one. */
export function readFiles(workspace: Workspace, id: number, pictures: SentFiles): Promise<Read> {
  const reading = Effect.gen(function* () {
    const batch = yield* beforeDocuments(id, pictures);
    const files: SentAttachment[] = [];
    for (const file of batch) {
      if (file.kind === "txt") {
        files.push({ name: file.name, size: file.size, text: file.text });
        continue;
      }
      const { name, bytes, kind } = file;
      if (kind === null) {
        files.push({ name, bytes });
        continue;
      }
      const read = yield* Effect.promise(() => readAttachment(kind, bytes));
      if ("reason" in read)
        return yield* new PictureRefused({ reason: read.reason, picture: name });
      files.push({ name, size: bytes.length, text: read.text });
    }
    return { files };
  });
  return workspace(reading.pipe(Effect.catchTag("PictureRefused", refusedAs)));
}

/** Runs `keep`, or says what refused a file. */
const keptBy = (
  workspace: Workspace,
  keep: ReturnType<typeof keepPictures | typeof answerWithFiles>,
): Promise<PicturesAnswer> => {
  const kept: PicturesAnswer = { kept: true };
  return workspace(keep.pipe(Effect.as(kept), Effect.catchTag("PictureRefused", refusedAs)));
};

/** Keeps the message with all its files, or says what refused one. */
export async function keptPictures(
  workspace: Workspace,
  folder: string,
  { application, text, pictures, fields, mentions }: PicturedMessage,
): Promise<PicturesAnswer> {
  const id = Number(application);
  const read = await readFiles(workspace, id, pictures);
  if (!("files" in read)) return read;
  return keptBy(workspace, keepPictures(folder, id, { text, fields, mentions }, read.files));
}

/** Keeps the person's answer on a question card with `files`, or says what refused one. */
export function keptAnswer(
  workspace: Workspace,
  folder: string,
  { application, number, text, save }: PicturedAnswer,
  files: readonly SentAttachment[],
): Promise<PicturesAnswer> {
  const given = { number, text, save };
  return keptBy(workspace, answerWithFiles(folder, Number(application), given, files));
}

/**
 * Keeps the message as `keptPictures` does, and starts `after` for one that was kept without
 * waiting for it. A failure of `after` goes to the error log: told to the page, it would put a
 * kept message back in the box.
 */
export async function keptThen(
  workspace: Workspace,
  folder: string,
  message: PicturedMessage,
  after: (application: number) => Promise<void>,
): Promise<PicturesAnswer> {
  const kept = await keptPictures(workspace, folder, message);
  if (kept.kept) void after(Number(message.application));
  return kept;
}

/** The picture the page asked for as an address it draws, or null when it has none such. */
export async function pictureAddress(
  workspace: Workspace,
  folder: string,
  { application, picture }: PictureAsk,
): Promise<string | null> {
  const shown = await workspace(shownPicture(folder, Number(application), picture));
  if (shown === null) return null;
  return `data:image/${shown.kind};base64,${Buffer.from(shown.bytes).toString("base64")}`;
}

/** The picture of the form the page asked for as an address it draws, or null when none was kept. */
export async function formPictureAddress(
  folder: string,
  { application, run, handoff }: FormPictureAsk,
): Promise<string | null> {
  const bytes = await formPictureBytes(folder, { application: Number(application), run, handoff });
  if (bytes === null) return null;
  return `data:image/png;base64,${Buffer.from(bytes).toString("base64")}`;
}
