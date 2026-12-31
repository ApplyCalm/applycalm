// How this computer reaches the phones that get notifications while their app is closed
// (phone-notices.ts). It stays outside the workspace, so no exported copy holds a key of the server.
import { readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { NoticesWay } from "@applycalm/core/phone-link/notices";
import { writePrivateFile } from "@applycalm/core/private-file";
import { Option, Schema } from "effect";
import { isMissing } from "./file-errors.ts";

export const PHONE_NOTICE_FILE = "phone-notices.json";

const KeptWay = Schema.Struct({
  ...NoticesWay.fields,
  /** Whether the last notification got through to the phone. */
  reached: Schema.Boolean,
});
export type KeptWay = typeof KeptWay.Type;

/** Each phone's way, by the phone's own public key in base64url. */
export type PhoneWays = ReadonlyMap<string, KeptWay>;

const Kept = Schema.fromJsonString(
  Schema.Struct({ phones: Schema.Record(Schema.String, KeptWay) }),
);
const readWays = Schema.decodeUnknownOption(Kept);
const writeWays = Schema.encodeSync(Kept);

/** What the app's `data` folder keeps, which is nothing until a phone turns notifications on. */
export async function waysIn(data: string): Promise<PhoneWays> {
  const file = join(data, PHONE_NOTICE_FILE);
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    if (isMissing(error)) return new Map();
    throw error;
  }
  const kept = readWays(text);
  // Said without the reason, which would quote a key into the log.
  if (Option.isNone(kept)) throw new Error(`${file} does not hold what ApplyCalm keeps there.`);
  return new Map(Object.entries(kept.value.phones));
}

export async function keepWays(data: string, ways: PhoneWays): Promise<void> {
  const file = join(data, PHONE_NOTICE_FILE);
  if (ways.size === 0) return rm(file, { force: true });
  // Written beside its place first, so a crash never leaves half a file there.
  const next = `${file}.next`;
  const text = writeWays({ phones: Object.fromEntries(ways) });
  await writePrivateFile(next, `${text}\n`, { flush: true });
  await rename(next, file);
}
