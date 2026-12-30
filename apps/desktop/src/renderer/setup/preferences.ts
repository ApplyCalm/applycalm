// Reads the set-up's preferences: what applications ask about the person, and what they look for.
import { type PreferenceField, readPreferences } from "@applycalm/core/preference-form";
import type { ContactInput } from "@applycalm/core/profile-inputs";
import type { Contact, SetupFacts } from "../../shared/profile.ts";
import { type Fields, type Read, readContact } from "@applycalm/core/profile-forms";

/** The facts the step shows, with the name while there is no profile. */
const SHOWN: readonly string[] = ["name", "place", "notice", "rightToWork", "languages"];

/** The fields of what the person looks for that say something once they are not empty. */
const LOOKS: readonly string[] = ["roles", "places", "remote", "salaryLow", "salaryHigh"];

const problemsOf = <I, K extends string>(read: Read<I, K>) =>
  "problems" in read ? read.problems : {};

export type SetupField = keyof ContactInput | PreferenceField;
type ReadSetupFacts = Read<SetupFacts, SetupField> | { readonly nothing: true };

/**
 * What "Save mine over it" saves. Finish leaves the step with nothing typed, but this press answers
 * a profile made elsewhere meanwhile, so it says which field a profile can't be without.
 */
export function readOverFacts(form: Fields, contact: Contact | undefined) {
  const read = readSetupFacts(form, contact);
  return "nothing" in read ? { problems: { name: "required" } as const } : read;
}

/** What to save, or `nothing` when a person with no profile yet left every fact empty. */
export function readSetupFacts(form: Fields, contact: Contact | undefined): ReadSetupFacts {
  if (contact === undefined && [...SHOWN, ...LOOKS].every((name) => form(name).trim() === ""))
    return { nothing: true };
  // With a profile, the step does not ask for the name again.
  const read = readContact((name) => {
    if (name === "name" && contact !== undefined) return contact.name;
    return SHOWN.includes(name) ? form(name) : "";
  });
  const looks = readPreferences(form);
  if ("problems" in read || "problems" in looks)
    return { problems: { ...problemsOf(read), ...problemsOf(looks) } };
  const { name, place, notice, rightToWork, languages } = read.input;
  const shown = { place, notice, rightToWork, languages, preferences: looks.input };
  return { input: contact === undefined ? { name, ...shown } : shown };
}
