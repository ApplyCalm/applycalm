import type { TFunction } from "i18next";
import { useEffect, useRef, useState } from "react";
import { Linking } from "react-native";
import type { Language } from "../languages.ts";
import { lockScreen } from "../phone.ts";
import { type Need, needLines } from "../screens/need-lines.ts";
import { needWords } from "../screens/need-words.ts";
import { useLink, useSettings } from "../use.ts";
import { type Tap, tapAt } from "./address.ts";

interface Frame {
  readonly language: Language;
  readonly t: TFunction;
  readonly opens: (tap: Tap) => void;
}

/** Opens what each tap on the lock screen shows, once. */
function useTaps(opens: Frame["opens"]): void {
  const { state } = useLink();
  const [tapped, setTapped] = useState<{ readonly shows: Tap | undefined }>();
  const done = useRef(tapped);
  useEffect(() => {
    if (lockScreen === undefined) return undefined;
    const hears = (address?: string | null) => setTapped({ shows: tapAt(address) });
    void Linking.getInitialURL().then(hears);
    const watching = Linking.addEventListener("url", ({ url }) => hears(url));
    return () => watching.remove();
  }, []);
  useEffect(() => {
    // The tap can have started the app, which reads first whether it knows a computer.
    if (state === "starting" || done.current === tapped) return;
    done.current = tapped;
    if (state === "paired" && tapped?.shows !== undefined) opens(tapped.shows);
  }, [state, tapped, opens]);
}

/** Keeps the lock screen's words and the person's choice, and opens what they tapped there. */
export function useLockScreen({ language, t, opens }: Frame): void {
  const { choices } = useSettings();
  useEffect(() => {
    const says = (need: Need) => needWords(t, needLines(need)[0] ?? need.kind);
    lockScreen?.speaks({ language, t, says });
  }, [language, t]);
  useEffect(() => {
    if (choices !== undefined) lockScreen?.wanted(choices.lockScreen ?? true);
  }, [choices]);
  useTaps(opens);
}
