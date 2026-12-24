// The languages of ApplyCalm's own screens (ARCHITECTURE §12.2). A new one is its message file,
// `locales/<code>/app.json`, and its line in each of the two lists here. The pickers, the page, the
// menus, the direction and the agent's tasks all read them.
import ar from "../../locales/ar/app.json" with { type: "json" };
import en from "../../locales/en/app.json" with { type: "json" };

export const LANGUAGES = ["en", "ar"] as const;
export type Language = (typeof LANGUAGES)[number];

/** The language every message is first written in, and the one shown when no other fits. */
export const SOURCE_LANGUAGE: Language = "en";

const MESSAGES = { en, ar } satisfies Readonly<Record<Language, object>>;

/** Every language's messages, as i18next takes them. */
export const messageResources = () =>
  Object.fromEntries(Object.entries(MESSAGES).map(([code, app]) => [code, { app }]));

/** What `word` picks from the messages of each language, such as a word no name may take. */
export const inEveryLanguage = (
  word: (messages: (typeof MESSAGES)[Language]) => string,
): readonly string[] => LANGUAGES.map((language) => word(MESSAGES[language]));

/** The language of the app's for a tag such as ar-EG or en_GB, or undefined when it has none. */
export function languageOfTag(tag: string): Language | undefined {
  const base = tag.toLowerCase().split(/[-_]/)[0];
  return LANGUAGES.find((language) => language === base);
}
