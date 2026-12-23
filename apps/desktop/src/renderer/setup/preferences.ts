// Reads the set-up's preferences into the profile's contact facts, which hold them today.
import type { Contact } from "../../shared/profile.ts";
import { type Fields, readContact } from "../profile/form-values.ts";

/** The facts the step shows. Every other one stays as the profile has it. */
const SHOWN: readonly string[] = ["name", "place", "notice", "rightToWork", "languages"];

const savedText = (contact: Contact, name: string): string => {
  const saved = new Map<string, string | readonly string[]>(Object.entries(contact)).get(name);
  return typeof saved === "object" ? saved.join("\n") : (saved ?? "");
};

/** What to save, or `nothing` when a person with no profile yet left every fact empty. */
export function readPreferences(
  form: Fields,
  contact: Contact | undefined,
): ReturnType<typeof readContact> | { readonly nothing: true } {
  if (contact === undefined && SHOWN.every((name) => form(name).trim() === ""))
    return { nothing: true };
  // With a profile, the step does not ask for the name again.
  const fromForm = (name: string) =>
    contact === undefined || (name !== "name" && SHOWN.includes(name));
  return readContact((name) => {
    if (fromForm(name)) return form(name);
    return contact === undefined ? "" : savedText(contact, name);
  });
}
