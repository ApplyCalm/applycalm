// The side the screens start from. The phone's system takes a change when the app starts again.
import { reloadAppAsync } from "expo";
import { I18nManager } from "react-native";
import { isRightToLeft, type Language } from "../languages.ts";

/** Whether `language` is read in the direction the screens have now. */
export const fitsDirection = (language: Language): boolean =>
  I18nManager.isRTL === isRightToLeft(language);

/** Turns the screens for `language` and starts the app again. */
export async function turnFor(language: Language): Promise<void> {
  const turned = isRightToLeft(language);
  I18nManager.allowRTL(turned);
  I18nManager.forceRTL(turned);
  await reloadAppAsync("The language is read in the other direction.");
}
