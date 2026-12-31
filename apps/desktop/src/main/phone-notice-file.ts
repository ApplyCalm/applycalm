// How this computer reaches the phones that get notifications while their app is closed
// (phone-notices.ts). It stays outside the workspace, so no exported copy holds a key of the server.
import { readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { type HandedLockScreen, NoticesSet, NoticesWay } from "@applycalm/core/phone-link/notices";
import { writePrivateFile } from "@applycalm/core/private-file";
import { Option, Redacted, Schema } from "effect";
import { isMissing } from "./file-errors.ts";

export const PHONE_NOTICE_FILE = "phone-notices.json";

const KeptWay = Schema.Struct({
  ...NoticesWay.fields,
  /** Whether the last notification got through to the phone. */
  reached: Schema.Boolean,
  /** The last status this computer took off the phone. */
  tookOff: NoticesSet.fields.tookOff,
});
export type KeptWay = typeof KeptWay.Type;

/** Each phone's way, by the phone's own public key in base64url. */
export type PhoneWays = ReadonlyMap<string, KeptWay>;

/** A phone by its own public key, and the way to it. */
export interface ToPhone {
  readonly publicKey: string;
  readonly way: NoticesWay;
}

/** A phone with the status that stands on its lock screen. */
export interface WithLockScreen extends ToPhone {
  readonly lockScreen: HandedLockScreen;
}

/** The phone of `publicKey`, where `way` has a status on its lock screen. */
export const showing = (publicKey: string, way: KeptWay | undefined): readonly WithLockScreen[] =>
  way?.lockScreen === undefined ? [] : [{ publicKey, way, lockScreen: way.lockScreen }];

/** The status this computer took off last, which outlives the next way the phone hands over. */
export const tookOffIn = (way: KeptWay | undefined): Pick<KeptWay, "tookOff"> =>
  way?.tookOff === undefined ? {} : { tookOff: way.tookOff };

/** Whether both reach the same phone with the same key. */
export const sameWay = (one: NoticesWay, other: NoticesWay): boolean =>
  one.phone === other.phone && Redacted.value(one.key) === Redacted.value(other.key);

/** Whether both are the same status, reached the same way. */
export const sameStatus = (one: WithLockScreen, other: WithLockScreen): boolean =>
  sameWay(one.way, other.way) && one.lockScreen.status === other.lockScreen.status;

/** Whether the phone hands over what this computer keeps of it already. */
export const sameWords = (one: NoticesWay, other: NoticesWay): boolean =>
  one.language === other.language &&
  JSON.stringify(one.lockScreen) === JSON.stringify(other.lockScreen);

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
