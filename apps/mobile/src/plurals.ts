// The plural form of a count, for the phone's engine, which has no Intl.PluralRules. i18next would
// otherwise know one and many alone, and Arabic has six forms. These are Unicode's rules for the
// whole numbers of the app's two languages.
import { type Language, languageOf } from "./languages.ts";

type Form = "zero" | "one" | "two" | "few" | "many" | "other";

const FORMS: Readonly<Record<Language, readonly Form[]>> = {
  en: ["one", "other"],
  ar: ["zero", "one", "two", "few", "many", "other"],
};

const FIRST_FORMS: readonly Form[] = ["zero", "one", "two"];

/** The form that a whole number of things takes in `language`. */
export function formOf(language: Language, count: number): Form {
  if (language === "en") return count === 1 ? "one" : "other";
  const rest = count % 100;
  return FIRST_FORMS[count] ?? (rest >= 3 && rest <= 10 ? "few" : rest >= 11 ? "many" : "other");
}

/** What i18next asks of Intl.PluralRules. */
export class OwnPlurals {
  readonly #language: Language;

  constructor(language: string) {
    this.#language = languageOf([language]);
  }

  select(count: number): Form {
    return formOf(this.#language, count);
  }

  resolvedOptions(): { readonly pluralCategories: readonly Form[] } {
    // A copy, as i18next puts them in an order of its own.
    return { pluralCategories: [...FORMS[this.#language]] };
  }
}

/** Gives the engine these rules where it has none. */
export function withPlurals(): void {
  if (!("PluralRules" in Intl))
    Object.defineProperty(Intl, "PluralRules", { value: OwnPlurals, configurable: true });
}
