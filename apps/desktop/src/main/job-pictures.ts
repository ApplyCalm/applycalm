// The attachments of a message, between the page and the store: a message the page sent with
// files is kept or refused whole, and the page is given a picture of its own application to
// draw in the feed. Neither names a file's path (PROGRESS, Questions 68).
import {
  keepPictures,
  type SentAttachment,
  shownPicture,
  takesPictures,
} from "@applycalm/core/attachments";
import { documentKind, DOCUMENT_TEXT_MAX, PICTURE_BYTES_MAX } from "@applycalm/core/picture-kind";
import { docxSize } from "@applycalm/resume-engine/extract";
import { formPictureBytes } from "@applycalm/core/form-pictures";
import { Effect } from "effect";
import type {
  FormPictureAsk,
  PictureAsk,
  PicturedMessage,
  PicturesAnswer,
} from "../shared/job-pictures.ts";
import type { Workspace } from "./workspace.ts";
import { readDocument } from "./cv-files.ts";

/**
 * Keeps the message with all its files. What refuses an attachment is
 * the person's to read, so it comes back as its reason. Any other failure rises.
 */
export async function keptPictures(
  workspace: Workspace,
  folder: string,
  { application, text, pictures }: PicturedMessage,
): Promise<PicturesAnswer> {
  const files: SentAttachment[] = [];
  // Extract before opening a write transaction. The store checks the site again at commit.
  let checked = false;
  for (const { name, bytes } of pictures) {
    const kind = documentKind(bytes);
    if (kind === null) {
      files.push({ name, bytes });
      continue;
    }
    if (!checked && !(await workspace(takesPictures(Number(application)))))
      return { kept: false, reason: "early" };
    checked = true;
    if (kind === "docx") {
      const size = await docxSize(bytes, PICTURE_BYTES_MAX);
      if (size !== "fits") return { kept: false, reason: size, picture: name };
    }
    const read = await readDocument(kind, bytes);
    if (read.text === undefined)
      return {
        kept: false,
        reason: read.state === "pictures" ? "noText" : "unreadable",
        picture: name,
      };
    if (read.text.length > DOCUMENT_TEXT_MAX)
      return { kept: false, reason: "longText", picture: name };
    files.push({ name, size: bytes.length, text: read.text });
  }
  const kept: PicturesAnswer = { kept: true };
  return workspace(
    keepPictures(folder, Number(application), text, files).pipe(
      Effect.as(kept),
      Effect.catchTag("PictureRefused", ({ reason, picture }) =>
        Effect.succeed<PicturesAnswer>({
          kept: false,
          reason,
          ...(picture === undefined ? {} : { picture }),
        }),
      ),
    ),
  );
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
