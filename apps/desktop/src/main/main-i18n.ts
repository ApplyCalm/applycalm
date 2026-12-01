import { createInstance, type i18n } from "i18next";
import ar from "../../locales/ar/app.json";
import en from "../../locales/en/app.json";
import type { Language } from "../shared/settings.ts";

/** The main process's own messages, for the parts the system draws, such as the menu. */
export async function startMainI18n(language: Language): Promise<i18n> {
  const instance = createInstance();
  await instance.init({
    resources: { en: { app: en }, ar: { app: ar } },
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
