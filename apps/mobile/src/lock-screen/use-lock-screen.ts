import type { TFunction } from "i18next";
import { useEffect } from "react";
import { Linking } from "react-native";
import type { Language } from "../languages.ts";
import { lockScreen } from "../phone.ts";
import { needTexts } from "../screens/need-texts.ts";
import { lockScreenOn } from "../settings/app-settings.ts";
import { useSettings } from "../use.ts";
import { type Tap, tapAt } from "@applycalm/core/phone-link/app-address";
import { keepAddress } from "./keep-address.ts";
import { useTapped } from "./use-tapped.ts";
import { lockScreenTexts } from "./words.ts";

interface Frame {
  readonly language: Language;
  readonly t: TFunction;
  readonly opens: (tap: Tap) => void;
}

// It hears from the app's start, before the phone is unlocked and the screens stand.
const follows = lockScreen === undefined ? undefined : keepAddress(Linking);

/** Hears each tap on the lock screen, which opens the app with an address. */
function useTaps(opens: Frame["opens"]): void {
  const hears = useTapped(opens);
  useEffect(() => follows?.((address) => hears(tapAt(address))), [hears]);
}

/** Keeps the lock screen's words and the person's choice, and opens what they tapped there. */
export function useLockScreen({ language, t, opens }: Frame): void {
  const { choices } = useSettings();
  useEffect(() => {
    lockScreen?.speaks(language, lockScreenTexts(language, t, needTexts(t)));
  }, [language, t]);
  useEffect(() => {
    if (choices !== undefined) lockScreen?.wanted(lockScreenOn(choices));
  }, [choices]);
  useTaps(opens);
}
