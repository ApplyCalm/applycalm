import { createInstance, type i18n } from "i18next";
import { type Language, messageResources } from "../shared/languages.ts";

/** The main process's own messages, for the parts the system draws, such as the menu. */
export async function startMainI18n(language: Language): Promise<i18n> {
  const instance = createInstance();
  await instance.init({
    resources: messageResources(),
    lng: language,
    ns: ["app"],
    defaultNS: "app",
    // A missing key is caught by the message check, never hidden behind English.
    fallbackLng: false,
    // The system draws a menu's text as plain text, never as HTML.
    interpolation: { escapeValue: false },
  });
  return instance;
}

/** Moves `text` to `language`, then runs `after`, which may already say something in it. */
export async function followLanguage(
  text: i18n,
  language: Language,
  { moved, after }: { readonly moved: () => void; readonly after: () => void },
): Promise<void> {
  if (language !== text.language) {
    await text.changeLanguage(language);
    moved();
  }
  after();
}
