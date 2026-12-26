import { createInstance, type i18n } from "i18next";
import { initReactI18next } from "react-i18next";
import { type Language, LANGUAGES, messageResources, SOURCE_LANGUAGE } from "./languages.ts";
import { withPlurals } from "./plurals.ts";

/** The app's words in `language`, ready at once, as the messages are part of the app. */
export function wordsIn(language: Language): i18n {
  withPlurals();
  const words = createInstance();
  void words.use(initReactI18next).init({
    lng: language,
    fallbackLng: SOURCE_LANGUAGE,
    supportedLngs: LANGUAGES,
    defaultNS: "app",
    resources: messageResources(),
    interpolation: { escapeValue: false },
    initAsync: false,
  });
  return words;
}
