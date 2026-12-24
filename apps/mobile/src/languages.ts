// The languages of the phone's own screens, the same as the desktop's (ARCHITECTURE §12.2). A new
// one is its message file, `locales/<code>/app.json`, and its line in each list here.
import ar from "../locales/ar/app.json" with { type: "json" };
import en from "../locales/en/app.json" with { type: "json" };

export const LANGUAGES = ["en", "ar"] as const;
export type Language = (typeof LANGUAGES)[number];

/** The language shown when the phone's own is not one of these. */
export const SOURCE_LANGUAGE: Language = "en";

/** Each language in its own words, so a person who cannot read the others finds it. */
export const LANGUAGE_NAMES: Readonly<Record<Language, string>> = { en: "English", ar: "العربية" };

const MESSAGES: Readonly<Record<Language, object>> = { en, ar };
const RIGHT_TO_LEFT: readonly Language[] = ["ar"];

/** Every language's messages, as i18next takes them. */
export const messageResources = () =>
  Object.fromEntries(Object.entries(MESSAGES).map(([code, app]) => [code, { app }]));

export const isRightToLeft = (language: Language): boolean => RIGHT_TO_LEFT.includes(language);

/** The languages written from right to left. The phone's engine cannot say which they are. */
const WRITTEN_FROM_RIGHT = new Set("ar dv he iw ks ckb ps fa sd ur ug yi ji".split(" "));

/** Whether a page in the language of `tag`, such as fa-IR, begins its lines at the right. */
export const writtenFromRight = (tag: string): boolean =>
  WRITTEN_FROM_RIGHT.has(tag.toLowerCase().split(/[-_]/)[0] ?? "");

const ARABIC_LETTER = /[\u0600-\u06ff]/;

/** The language whose typeface sets `text`. A company's name can be Arabic in an English app, and
 * the Arabic face has Latin letters too. */
export const faceLanguage = (text: unknown, shown: Language): Language =>
  typeof text === "string" && ARABIC_LETTER.test(text) ? "ar" : shown;

/** The first of the phone's languages that the app has. `tags` are such as ar-EG. */
export function languageOf(tags: readonly string[]): Language {
  const bases = tags.map((tag) => tag.toLowerCase().split(/[-_]/)[0]);
  const known = bases.flatMap((base) => LANGUAGES.filter((language) => language === base));
  return known[0] ?? SOURCE_LANGUAGE;
}
