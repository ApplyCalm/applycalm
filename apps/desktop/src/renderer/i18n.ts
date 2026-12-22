import { createInstance, type i18n } from "i18next";
import { Schema } from "effect";
import { createContext, use } from "react";
import { initReactI18next, useTranslation } from "react-i18next";
import type en from "../../locales/en/app.json";
import { messageResources, SOURCE_LANGUAGE } from "../shared/languages.ts";
import { type Digits, directionOf, type Language, LanguageSchema } from "../shared/settings.ts";
import { ChoicesContext } from "./choices.ts";
import { type Locale, localeOf } from "./format.ts";

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "app";
    resources: { app: typeof en };
  }
}

/** Sets the page's language, its direction and the window's title. */
export function showLanguage(instance: i18n, language: Language): void {
  const root = document.documentElement;
  root.lang = language;
  root.dir = directionOf(language);
  document.title = instance.t("product");
}

export async function startI18n(language: Language): Promise<i18n> {
  const instance = createInstance();
  await instance.use(initReactI18next).init({
    resources: messageResources(),
    lng: language,
    ns: ["app"],
    defaultNS: "app",
    // A missing key is caught by the message check, never hidden behind English.
    fallbackLng: false,
    // React escapes every string it renders.
    interpolation: { escapeValue: false },
  });
  showLanguage(instance, language);
  return instance;
}

const isLanguage = Schema.is(LanguageSchema);

/** The page's language. */
export function useLanguage(): Language {
  const { i18n: instance } = useTranslation();
  return isLanguage(instance.language) ? instance.language : SOURCE_LANGUAGE;
}

/** The digits the person chose. */
export const DigitsContext = createContext<Digits>("latn");

/** The page's language with the person's digits and clock, for every date, time and number in it. */
export function useLocale(): Locale {
  return localeOf(useLanguage(), use(DigitsContext), use(ChoicesContext).timeFormat);
}
