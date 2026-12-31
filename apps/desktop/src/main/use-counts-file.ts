// The days of use that wait to be sent (use-counts.ts). The file stands outside the workspace, so no
// exported copy holds it, and it is there only while the person has the counts on.
import { readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { writePrivateFile } from "@applycalm/core/private-file";
import { Option, Schema } from "effect";
import { isMissing } from "./file-errors.ts";

export const USE_COUNTS_FILE = "use-counts.json";

const Day = Schema.String.check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/u));

const Going = Schema.Struct({
  day: Day,
  /** The moment it begins. It ends where the next day of use begins, in whatever time zone. */
  from: Schema.String,
  /** The version of the app that ran on it last. */
  version: Schema.String,
});
/** A day of use that is not sent yet. */
export type Going = typeof Going.Type;

const KeptDays = Schema.Struct({
  /** The moment the person turned the counts on. Nothing before it is counted. */
  since: Schema.String,
  /** The days the app ran on and has not sent, oldest first. The last of them goes on. */
  waiting: Schema.Array(Going),
  /** The last day it sent. */
  sent: Schema.optionalKey(Day),
});
export type KeptDays = typeof KeptDays.Type;

const Kept = Schema.fromJsonString(KeptDays);
const read = Schema.decodeUnknownOption(Kept);
const write = Schema.encodeSync(Kept);

/** What the app's `data` folder keeps, or undefined where it keeps none. A file that something else
 * changed counts as none too, as nothing in it is worth more than a fresh start. */
export async function daysIn(data: string): Promise<KeptDays | undefined> {
  const file = join(data, USE_COUNTS_FILE);
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
  return Option.getOrUndefined(read(text));
}

const besideIt = (file: string) => `${file}.next`;

export async function keepDays(data: string, kept: KeptDays): Promise<void> {
  const file = join(data, USE_COUNTS_FILE);
  // Written beside its place first, so a crash never leaves half a file there.
  const next = besideIt(file);
  await writePrivateFile(next, `${write(kept)}\n`, { flush: true });
  await rename(next, file);
}

/** Also of a file that was written and never came to its place. */
export async function forgetDays(data: string): Promise<void> {
  const file = join(data, USE_COUNTS_FILE);
  await rm(file, { force: true });
  await rm(besideIt(file), { force: true });
}
