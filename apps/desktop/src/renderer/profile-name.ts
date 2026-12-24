import { useTranslation } from "react-i18next";
import type { BrowserProfile } from "../shared/browser-profiles.ts";

/** Gives a browser profile's name, which is the app's own word for the first until it has one. */
export function useProfileName(): (profile: BrowserProfile) => string {
  const { t } = useTranslation();
  return ({ name }) => name ?? t("settings.profiles.first");
}
