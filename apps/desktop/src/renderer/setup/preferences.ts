// Reads the set-up's preferences, which the profile's contact facts hold today.
import type { Contact, SetupFacts } from "../../shared/profile.ts";
import { type Fields, readContact } from "@applycalm/core/profile-forms";

/** The facts the step shows, with the name while there is no profile. */
const SHOWN: readonly string[] = ["name", "place", "notice", "rightToWork", "languages"];

type ReadSetupFacts =
  | { readonly input: SetupFacts }
  | Extract<ReturnType<typeof readContact>, { readonly problems: unknown }>
  | { readonly nothing: true };

/** What to save, or `nothing` when a person with no profile yet left every fact empty. */
export function readSetupFacts(form: Fields, contact: Contact | undefined): ReadSetupFacts {
  if (contact === undefined && SHOWN.every((name) => form(name).trim() === ""))
    return { nothing: true };
  // With a profile, the step does not ask for the name again.
  const read = readContact((name) => {
    if (name === "name" && contact !== undefined) return contact.name;
    return SHOWN.includes(name) ? form(name) : "";
  });
  if ("problems" in read) return read;
  const { name, place, notice, rightToWork, languages } = read.input;
  const shown = { place, notice, rightToWork, languages };
  return { input: contact === undefined ? { name, ...shown } : shown };
}
