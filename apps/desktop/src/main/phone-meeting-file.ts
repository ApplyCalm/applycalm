// The keys by which this computer meets its phones at ApplyCalm's own server (phone-meeting.ts).
// They stay outside the workspace, so no exported copy holds one.
import { readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { writePrivateFile } from "@applycalm/core/private-file";
import { MeetKey } from "@applycalm/server-contract/meeting";
import { Option, Schema } from "effect";
import { isMissing } from "./file-errors.ts";

export const PHONE_MEETING_FILE = "phone-meeting.json";

/** A key and when this computer made it. */
const Made = Schema.Struct({ key: MeetKey, at: Schema.Int });

const KeysSchema = Schema.Struct({
  /** The key this computer waits with. The phone has said that it keeps its own part. */
  kept: Schema.optionalKey(Made),
  /** The next one, from the welcome that offers it until the phone says the same of it. */
  offered: Schema.optionalKey(Made),
});
export type Keys = typeof KeysSchema.Type;

/** The keys for each phone, by the phone's own public key in base64url. */
export type PhoneKeys = ReadonlyMap<string, Keys>;

const Kept = Schema.fromJsonString(
  Schema.Struct({ phones: Schema.Record(Schema.String, KeysSchema) }),
);
const read = Schema.decodeUnknownOption(Kept);
const write = Schema.encodeSync(Kept);

/**
 * What the app's `data` folder keeps, or nothing where `damaged` hears that the file holds something
 * else. It fails where the file cannot be read now, as its keys may still be good.
 */
export async function keysIn(data: string, damaged: (error: Error) => void): Promise<PhoneKeys> {
  const file = join(data, PHONE_MEETING_FILE);
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    if (isMissing(error)) return new Map();
    throw error;
  }
  const kept = read(text);
  if (Option.isSome(kept)) return new Map(Object.entries(kept.value.phones));
  // Said without the reason, which would quote a key into the log.
  damaged(new Error(`${file} does not hold what ApplyCalm keeps there.`));
  return new Map();
}

export async function keepKeys(data: string, keys: PhoneKeys): Promise<void> {
  const file = join(data, PHONE_MEETING_FILE);
  // Written beside its place first, so a crash never leaves half a file there.
  const next = `${file}.next`;
  if (keys.size === 0) {
    await Promise.all([file, next].map((one) => rm(one, { force: true })));
    return;
  }
  const text = write({ phones: Object.fromEntries(keys) });
  await writePrivateFile(next, `${text}\n`, { flush: true });
  await rename(next, file);
}
