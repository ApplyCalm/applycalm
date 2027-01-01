// The currencies a salary may be in, by name in the app's language. The desktop asks the platform for
// the names (renderer/profile/currencies.ts), and the phone's JavaScript engine has none to give.
import NAMES from "./currency-names.json" with { type: "json" };
import { plain } from "@applycalm/core/phone-side/plain";
import type { Language } from "./languages.ts";

const names = { en: new Map(Object.entries(NAMES.en)), ar: new Map(Object.entries(NAMES.ar)) };

/** A currency's name with its code, so a search finds it by either. */
export function currencyName(code: string, language: Language): string {
  const name = names[language].get(code);
  return name === undefined || name === code ? code : `${name} (${code})`;
}

/** Show matching preferred currencies first, then the rest by name. */
export function currenciesWith(typed: string, language: Language, first: readonly string[] = []) {
  const query = plain(typed);
  const all = names[language];
  return [...new Set([...first.filter((code) => all.has(code)), ...all.keys()])]
    .map((id) => ({ id, label: currencyName(id, language) }))
    .filter(({ label }) => plain(label).includes(query));
}
