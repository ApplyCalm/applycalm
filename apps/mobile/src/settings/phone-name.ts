// The name the computer shows for this phone, which the person can change from here.
import { PhoneName } from "@applycalm/core/phone-link/phone-name";
import { Schema } from "effect";
import type { PhoneLink } from "@applycalm/core/phone-side/phone-link";

/** The longest name the computer takes. */
export const MOST_LETTERS = 60;

export type NameEnd = "saved" | "notName" | "refused" | "unsure";

const isName = Schema.is(PhoneName);

/** Asks the computer to call this phone `typed`, and says what became of it. */
export async function keepsName(link: PhoneLink, typed: string): Promise<NameEnd> {
  const name = typed.trim();
  if (!isName(name)) return "notName";
  const { state } = await link.rename(name);
  if (state === "done") return "saved";
  return state === "unknown" ? "unsure" : "refused";
}
