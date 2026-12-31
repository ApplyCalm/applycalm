import { Option, Schema } from "effect";
import type { Tap } from "@applycalm/core/phone-link/app-address";

// The server and Apple carried it, so it says which application to open and can do nothing there.
const Carried = Schema.Struct({ application: Schema.String.check(Schema.isPattern(/^\d{1,9}$/u)) });
const read = Schema.decodeUnknownOption(Carried);

/** What a tap on a notification that carries `data` shows. One that names no application opens the
 * list of all. */
export const tapOn = (data: unknown): Tap => ({
  application: Option.getOrUndefined(read(data))?.application,
});
