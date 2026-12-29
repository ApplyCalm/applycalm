// What Approve CV keeps beside resume.pdf in the application's folder: resume.json, the CV as it
// printed and its card as approved (ARCHITECTURE §7, step 4; Questions 13). The record reads the
// CV back from it to show what was sent (Questions 25).
import { constants } from "node:fs";
import { access, type FileHandle, lstat, open, readFile, realpath } from "node:fs/promises";
import { join, relative } from "node:path";
import { applicationFolder } from "@applycalm/core/applications";
import { isApprovedFile, MADE_PDF } from "@applycalm/core/approved-files";
import { sentCv } from "@applycalm/core/tracking";
import type { PrintableCv } from "@applycalm/resume-engine/print";
import { Effect, Schema } from "effect";
import { PrintableCvSchema, SAVED_PDF_BYTES_MAX } from "../shared/cv-sheet.ts";
import { type TailoredCv, TailoredCvSchema } from "../shared/tailored-cv.ts";
import { isMissing } from "./file-errors.ts";
import type { Workspace } from "./workspace.ts";

export const SAVED = "resume.json";
export const SAVED_PDF = MADE_PDF;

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

/** What an approval saved in the application's folder `at`, or null when its file is gone. */
export async function savedIn(at: string) {
  try {
    return parseSaved(await readFile(join(at, SAVED), "utf8"));
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

/** Application `id`'s CV card as the person approved it, or null when its file is gone. */
export async function savedCard(
  workspace: Workspace,
  folder: string,
  id: number,
): Promise<TailoredCv | null> {
  const saved = await savedIn(await workspace(folderOf(folder, id)));
  return saved?.card ?? null;
}

/** Shows the CV file application `id` sends in the system's file manager, once it is there. */
export async function showCvFile(
  workspace: Workspace,
  folder: string,
  id: number,
  reveal: (file: string) => void,
): Promise<void> {
  const at = await workspace(folderOf(folder, id));
  const sent = (await workspace(sentCv(id)))?.file ?? SAVED_PDF;
  if (!isApprovedFile(sent)) throw new Error(`Application ${id} names no CV file of its own.`);
  const file = join(at, sent);
  await access(file);
  reveal(file);
}

const CHUNK = 64 * 1024;

/** The file's bytes in a buffer of their own, or null once they pass `most`, however it grows. */
async function readAtMost(file: FileHandle, most: number): Promise<Uint8Array | null> {
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const chunk = new Uint8Array(CHUNK);
    const { bytesRead } = await file.read(chunk, 0, CHUNK, null);
    if (bytesRead === 0) break;
    total += bytesRead;
    if (total > most) return null;
    chunks.push(chunk.subarray(0, bytesRead));
  }
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  return bytes;
}

/**
 * Application `id`'s saved resume.pdf, for the page's viewer. Its bytes go to the page, so it must
 * be the file in the application's own folder: a link in place of the file or of a folder above
 * it in the data folder is refused, and so is a pipe or a device, which an open could wait on.
 */
export async function savedPdf(
  workspace: Workspace,
  folder: string,
  id: number,
): Promise<Uint8Array> {
  const at = await workspace(folderOf(folder, id));
  const real = await realpath(at);
  if (real !== join(await realpath(folder), relative(folder, at)))
    throw new Error(`The folder of application ${id} is a link.`);
  const pdf = join(real, SAVED_PDF);
  const seen = await lstat(pdf);
  if (!seen.isFile()) throw new Error(`${SAVED_PDF} of application ${id} is no file.`);
  const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
  const file = await open(pdf, flags);
  try {
    const stats = await file.stat();
    if (!stats.isFile() || stats.ino !== seen.ino || stats.dev !== seen.dev)
      throw new Error(`${SAVED_PDF} of application ${id} changed as it opened.`);
    const bytes = await readAtMost(file, SAVED_PDF_BYTES_MAX);
    if (bytes === null)
      throw new Error(
        `${SAVED_PDF} of application ${id} is larger than ${SAVED_PDF_BYTES_MAX} bytes.`,
      );
    return bytes;
  } finally {
    await file.close();
  }
}
