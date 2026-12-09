// What Approve CV keeps beside resume.pdf in the application's folder: resume.json, the CV as it
// printed and its card as approved (ARCHITECTURE §7, step 4; Questions 13). The record reads the
// CV back from it to show what was sent (Questions 25).
import { constants } from "node:fs";
import { access, open, readFile } from "node:fs/promises";
import { join } from "node:path";
import { applicationFolder } from "@applycalm/core/applications";
import type { PrintableCv } from "@applycalm/resume-engine/print";
import { Effect, Schema } from "effect";
import { PrintableCvSchema, SAVED_PDF_BYTES_MAX } from "../shared/cv-sheet.ts";
import { TailoredCvSchema } from "../shared/job.ts";
import type { Workspace } from "./workspace.ts";

export const SAVED = "resume.json";
export const SAVED_PDF = "resume.pdf";

/** What resume.json holds: the CV as printed, and its card as the person approved it. */
export const parseSaved = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Struct({ printed: PrintableCvSchema, card: TailoredCvSchema })),
);

/** The folder of application `id`, which recording its job made. */
export const folderOf = (folder: string, id: number) =>
  Effect.gen(function* () {
    const dir = yield* applicationFolder(id);
    if (dir === null) return yield* Effect.die(new Error(`Application ${id} has no folder.`));
    return join(folder, dir);
  });

/** Application `id`'s CV as Approve CV printed it. It fails when none was saved. */
export async function savedPrint(
  workspace: Workspace,
  folder: string,
  id: number,
): Promise<PrintableCv> {
  const at = await workspace(folderOf(folder, id));
  return parseSaved(await readFile(join(at, SAVED), "utf8")).printed;
}

/** Opens application `id`'s saved resume.pdf in the system file manager, verifying it exists first. */
export async function showCvFile(
  workspace: Workspace,
  folder: string,
  id: number,
  reveal: (file: string) => void,
): Promise<void> {
  const at = await workspace(folderOf(folder, id));
  const pdf = join(at, SAVED_PDF);
  await access(pdf);
  reveal(pdf);
}

/**
 * Application `id`'s saved resume.pdf, for the page's viewer. Its bytes go to the page, so a link
 * in its place is refused rather than followed.
 */
export async function savedPdf(
  workspace: Workspace,
  folder: string,
  id: number,
): Promise<Uint8Array> {
  const at = await workspace(folderOf(folder, id));
  const file = await open(join(at, SAVED_PDF), constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const stats = await file.stat();
    if (!stats.isFile()) throw new Error(`${SAVED_PDF} of application ${id} is no file.`);
    if (stats.size > SAVED_PDF_BYTES_MAX)
      throw new Error(
        `${SAVED_PDF} of application ${id} is larger than ${SAVED_PDF_BYTES_MAX} bytes.`,
      );
    const bytes = await file.readFile();
    return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  } finally {
    await file.close();
  }
}
