// The pictures of a message, between the page and the store: a message the page sent with
// pictures is kept or refused whole, and the page is given a picture of its own application to
// draw in the feed. Neither names a file's path (PROGRESS, Questions 68).
import { keepPictures, shownPicture } from "@applycalm/core/attachments";
import { Effect } from "effect";
import type { PictureAsk, PicturedMessage, PicturesAnswer } from "../shared/job-pictures.ts";
import type { Workspace } from "./workspace.ts";

/**
 * Keeps the message with its pictures in the workspace at `folder`. What refuses the pictures is
 * the person's to read, so it comes back as its reason. Any other failure rises.
 */
export function keptPictures(
  workspace: Workspace,
  folder: string,
  { application, text, pictures }: PicturedMessage,
): Promise<PicturesAnswer> {
  const kept: PicturesAnswer = { kept: true };
  return workspace(
    keepPictures(folder, Number(application), text, pictures).pipe(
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
