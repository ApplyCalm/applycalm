// Which names a browser profile can take (browser-profiles.ts).
import { type BrowserProfile, type KeptProfiles, profilesOf } from "./browser-profiles.ts";
import { inEveryLanguage } from "./languages.ts";

/** What the app calls the first profile until it has a name, in each language it can speak. */
const FIRST_WORDS = inEveryLanguage(({ settings }) => settings.profiles.first);

/** What the person can read as the name of a profile. Only the first can be without one. */
const wordsOf = ({ name }: BrowserProfile) => (name === undefined ? FIRST_WORDS : [name]);

/** Whether another profile than `id` has `name`, as the person could not tell the two apart. */
export function nameTaken(settings: KeptProfiles, name: string, id?: string): boolean {
  return profilesOf(settings).some((one) => one.id !== id && wordsOf(one).includes(name));
}
