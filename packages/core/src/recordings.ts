// The recording of an application's tab (T3_FEATURES §7): pictures of it while its agent worked
// there, kept only once the person turned recordings on. They lie beside their message pictures,
// outside the application's folder, where no upload takes them (ARCHITECTURE §6.1).
import { mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { fileBytes, folderOf } from "./attachments.ts";
import { isMissing, writePrivateFile } from "./private-file.ts";

/** Where a picture of a recording is: its run, and when it was made, in milliseconds since 1970. */
export interface RecordedAt {
  readonly run: number;
  readonly at: number;
}

/** What an application's recordings may take. The oldest pictures go first. */
export interface RecordingLimits {
  readonly bytes: number;
  readonly days: number;
}
export const RECORDING_LIMITS: RecordingLimits = { bytes: 100 * 1024 * 1024, days: 30 };

const DAY_MS = 24 * 60 * 60 * 1000;
const NAME = /^recording-(\d+)-(\d+)\.jpg$/;
const HALF = /^recording-\d+-(\d+)\.jpg\.part$/;

const nameOf = ({ run, at }: RecordedAt) => `recording-${run}-${at}.jpg`;

/** The names in `dir`, or none when it is not there. */
async function namesIn(dir: string): Promise<string[]> {
  try {
    return await readdir(dir);
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
}

/** The pictures recorded of `application`, the oldest first. */
export async function recordedPictures(
  workspace: string,
  application: number,
): Promise<RecordedAt[]> {
  const names = await namesIn(folderOf(workspace, application));
  return names
    .flatMap((name) => {
      const [, run, at] = NAME.exec(name) ?? [];
      return run === undefined || at === undefined ? [] : [{ run: Number(run), at: Number(at) }];
    })
    .toSorted((one, other) => one.at - other.at);
}

/** The bytes of the picture recorded of `application` at `key`, or null when it is gone. */
export const recordedBytes = (workspace: string, application: number, key: RecordedAt) =>
  fileBytes(join(folderOf(workspace, application), nameOf(key)));

/** The bytes of `file`, or none when it was deleted meanwhile. */
async function sizeOf(file: string): Promise<number> {
  try {
    return (await stat(file)).size;
  } catch (error) {
    if (isMissing(error)) return 0;
    throw error;
  }
}

/**
 * Deletes the pictures of `application` that are too old, and then the oldest past the bytes. Says
 * whether any went.
 */
async function trim(
  workspace: string,
  application: number,
  { bytes, days }: RecordingLimits,
  now: number,
): Promise<boolean> {
  const dir = folderOf(workspace, application);
  let left = bytes;
  let went = false;
  for (const picture of (await recordedPictures(workspace, application)).toReversed()) {
    const file = join(dir, nameOf(picture));
    left -= await sizeOf(file);
    if (left >= 0 && now - picture.at <= days * DAY_MS) continue;
    await rm(file, { force: true });
    went = true;
  }
  return went;
}

/** Deletes what a write the app closed during left of a picture, a day after it was made. */
async function dropHalves(dir: string, now: number): Promise<void> {
  for (const name of await namesIn(dir)) {
    const at = HALF.exec(name)?.[1];
    if (at !== undefined && now - Number(at) > DAY_MS) await rm(join(dir, name), { force: true });
  }
}

/** Keeps `pictures` of `application`, each in a file only the person reads, within `limits`. */
export async function keepRecorded(
  workspace: string,
  application: number,
  pictures: readonly (RecordedAt & { readonly jpeg: Uint8Array })[],
  limits: RecordingLimits = RECORDING_LIMITS,
): Promise<void> {
  const dir = folderOf(workspace, application);
  await mkdir(dir, { recursive: true });
  for (const picture of pictures) {
    const file = join(dir, nameOf(picture));
    await writePrivateFile(`${file}.part`, picture.jpeg);
    await rename(`${file}.part`, file);
  }
  await trim(workspace, application, limits, pictures.at(-1)?.at ?? Date.now());
}

/** Deletes every picture recorded of `application`. */
export async function removeRecording(workspace: string, application: number): Promise<void> {
  const dir = folderOf(workspace, application);
  for (const name of await namesIn(dir))
    if (NAME.test(name) || HALF.test(name)) await rm(join(dir, name), { force: true });
}

/** Deletes the pictures past their days at `now`, and gives the applications that had some. */
export async function sweepRecordings(
  workspace: string,
  now: number,
  limits: RecordingLimits = RECORDING_LIMITS,
): Promise<number[]> {
  const lost: number[] = [];
  for (const name of await namesIn(join(workspace, "attachments"))) {
    if (!/^\d+$/.test(name)) continue;
    await dropHalves(folderOf(workspace, Number(name)), now);
    if (await trim(workspace, Number(name), limits, now)) lost.push(Number(name));
  }
  return lost;
}
