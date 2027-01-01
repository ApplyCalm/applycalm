import type { TFunction } from "i18next";
import { useEffect } from "react";
import { AppState } from "react-native";
import type { Language } from "../languages.ts";
import type { Tap } from "@applycalm/core/phone-link/app-address";
import { useTapped } from "../lock-screen/use-tapped.ts";
import { link, notices, notifications } from "../phone.ts";
import { useSettings } from "../use.ts";

interface Frame {
  readonly language: Language;
  readonly t: TFunction;
  readonly opens: (tap: Tap) => void;
}

/** With the computer connected, the app shows by itself what waits in an application. */
const shows = ({ application }: Tap): boolean => application === undefined || !link.isOpen();

/** Keeps the person's choice about notifications while the app is closed, and opens what they
 * tapped on one. */
export function useNotices({ language, t, opens }: Frame): void {
  const { choices } = useSettings();
  const wanted = choices === undefined ? undefined : (choices.notices ?? null);
  const hears = useTapped(opens);
  const name = t("notices.channel");
  useEffect(() => notices?.speaks(language, name), [language, name]);
  useEffect(() => {
    if (wanted !== undefined) notices?.wanted(wanted);
  }, [wanted]);
  useEffect(() => {
    const watching = AppState.addEventListener("change", (state) => {
      if (state === "active") notices?.front();
    });
    return () => watching.remove();
  }, []);
  useEffect(() => {
    if (notifications === undefined || typeof wanted !== "string") return undefined;
    const following = notifications.follows({ opens: hears, shows });
    return () => void following.then((ends) => ends());
  }, [wanted, hears]);
}
