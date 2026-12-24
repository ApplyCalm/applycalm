import { getLocales, useLocales } from "expo-localization";
import { Platform } from "react-native";
import { type Language, languageOf } from "../languages.ts";
import { ownName } from "../own-name.ts";

/** What this phone calls itself on the computer. An iPhone tells an app no more than its kind. */
export function thisPhone(): string {
  if (Platform.OS === "ios") return Platform.isPad ? "iPad" : "iPhone";
  if (Platform.OS !== "android") return Platform.OS;
  const { Brand: brand, Model: model } = Platform.constants;
  return ownName({ brand, model }, "Android");
}

const firstOf = (locales: ReturnType<typeof getLocales>): Language =>
  languageOf(locales.map(({ languageTag }) => languageTag));

/** The first of the phone's languages that the app has. */
export const phoneLanguage = (): Language => firstOf(getLocales());
/** The same for a part that stays, as Android changes the language of an app that runs. */
export const usePhoneLanguage = (): Language => firstOf(useLocales());
