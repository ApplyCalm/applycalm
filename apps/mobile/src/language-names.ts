// Languages by name in the app's language. The desktop asks the platform for them
// (renderer/language-names.ts), and the phone's JavaScript engine has no names to give.
import type { Language } from "./languages.ts";
import NAMES from "./language-names.json" with { type: "json" };

const named: Readonly<Record<Language, ReadonlyMap<string, string>>> = {
  en: new Map(Object.entries(NAMES.en)),
  ar: new Map(Object.entries(NAMES.ar)),
};

/** The code of a text whose language nobody knows (core's languages.ts). */
export const UNKNOWN_LANGUAGE = "und";

/** The name of the language with `code` in the app's language, or undefined where it has none. A
 * region or a script is left out. */
export const nameOfLanguage = (code: string, language: Language): string | undefined =>
  named[language].get(code.toLowerCase().split("-", 1).join());
