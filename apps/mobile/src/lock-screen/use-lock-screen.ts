import type { TFunction } from "i18next";
import { useEffect } from "react";
import { Linking } from "react-native";
import type { Language } from "../languages.ts";
import { lockScreen } from "../phone.ts";
import { type Need, needLines } from "../screens/need-lines.ts";
import { needWords } from "../screens/need-words.ts";
import { useSettings } from "../use.ts";
import { type Tap, tapAt } from "@applycalm/core/phone-link/app-address";
import { useTapped } from "./use-tapped.ts";
import { lockScreenWords } from "./words.ts";

interface Frame {
  readonly language: Language;
  readonly t: TFunction;
  readonly opens: (tap: Tap) => void;
}

/** Hears each tap on the lock screen, which opens the app with an address. */
function useTaps(opens: Frame["opens"]): void {
  const hears = useTapped(opens);
  useEffect(() => {
    if (lockScreen === undefined) return undefined;
    const heard = (address?: string | null) => hears(tapAt(address));
    void Linking.getInitialURL().then(heard);
    const watching = Linking.addEventListener("url", ({ url }) => heard(url));
    return () => watching.remove();
  }, [hears]);
}

/** Keeps the lock screen's words and the person's choice, and opens what they tapped there. */
export function useLockScreen({ language, t, opens }: Frame): void {
  const { choices } = useSettings();
  useEffect(() => {
    const says = (need: Need) => needWords(t, needLines(need)[0] ?? need.kind);
    lockScreen?.speaks(lockScreenWords(language, t, says));
  }, [language, t]);
  useEffect(() => {
    if (choices !== undefined) lockScreen?.wanted(choices.lockScreen ?? true);
  }, [choices]);
  useTaps(opens);
}
