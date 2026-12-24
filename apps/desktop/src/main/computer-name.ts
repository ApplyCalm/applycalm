// What this computer calls itself to a phone the person allowed, which shows it in its Settings.
import { PhoneName } from "@applycalm/core/phone-link/phone-name";
import { Schema } from "effect";

const fits = Schema.is(PhoneName);

/** The name in `host`, the system's own for this computer, or nothing when no phone takes it. */
export function computerName(host: string): { readonly name?: string } {
  const name = host.replace(/\.local$/i, "");
  return fits(name) ? { name } : {};
}
