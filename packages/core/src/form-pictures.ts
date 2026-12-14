// The picture of the form a fill run handed over as ready to submit, which the ready card shows
// (PRD, Journey B step 8). It may show what the person typed, so it lies beside their message
// pictures, outside the application's folder, where no upload takes it (ARCHITECTURE §6.1).
import { mkdir, readdir, rename } from "node:fs/promises";
import { join } from "node:path";
import { fileBytes, folderOf } from "./attachments.ts";
import { isMissing, writePrivateFile } from "./private-file.ts";

/**
 * Where a form's picture is: its fill run, and how many handoffs came before its own in the run.
 * A run's handoffs stay, where a held form's notes may go and move the events after them.
 */
export interface FormPictureAt {
  readonly run: number;
  readonly handoff: number;
}

/** A form's picture of `application`, where it is. */
export interface FormPictureKey extends FormPictureAt {
  readonly application: number;
}

const NAME = /^form-(\d+)-(\d+)\.png$/;

const fileOf = (workspace: string, { application, run, handoff }: FormPictureKey) =>
  join(folderOf(workspace, application), `form-${run}-${handoff}.png`);

/**
 * Keeps `png`, the picture of the form at `key`, in a file only the person reads. Its bytes go to a
 * name no listing takes, and then to its own, so the card never reads a picture half written.
 */
export async function keepFormPicture(
  workspace: string,
  key: FormPictureKey,
  png: Uint8Array,
): Promise<void> {
  await mkdir(folderOf(workspace, key.application), { recursive: true });
  const file = fileOf(workspace, key);
  await writePrivateFile(`${file}.part`, png);
  await rename(`${file}.part`, file);
}

/** The bytes of the picture at `key`, or null when none was kept. */
export const formPictureBytes = (workspace: string, key: FormPictureKey) =>
  fileBytes(fileOf(workspace, key));

/** Where each picture kept of `application`'s form is, or none before the first. */
export async function keptFormPictures(
  workspace: string,
  application: number,
): Promise<FormPictureAt[]> {
  let names: string[];
  try {
    names = await readdir(folderOf(workspace, application));
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
  return names.flatMap((name) => {
    const [, run, handoff] = NAME.exec(name) ?? [];
    return run === undefined || handoff === undefined
      ? []
      : [{ run: Number(run), handoff: Number(handoff) }];
  });
}
