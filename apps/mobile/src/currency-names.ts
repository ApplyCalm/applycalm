// The currencies a salary may be in, by name in the app's language. The desktop asks the platform for
// the names (renderer/profile/currencies.ts), and the phone's JavaScript engine has none to give.
import NAMES from "./currency-names.json" with { type: "json" };
import { plain } from "@applycalm/core/phone-side/plain";
import type { Language } from "./languages.ts";

/** A currency's name with its code, so a search finds it by either. */
export function currencyName(code: string, language: Language): string {
  const name = new Map(Object.entries(NAMES[language])).get(code);
  return name === undefined || name === code ? code : `${name} (${code})`;
}

/** The currencies whose name or code holds what the person typed: those of `first`, and the others by
 * name. */
export const currenciesWith = (typed: string, language: Language, first: readonly string[] = []) =>
  [
    ...new Set([
      ...first.filter((code) => Object.hasOwn(NAMES[language], code)),
      ...Object.keys(NAMES[language]),
    ]),
  ]
    .map((id) => ({ id, label: currencyName(id, language) }))
    .filter(({ label }) => plain(label).includes(plain(typed)));
