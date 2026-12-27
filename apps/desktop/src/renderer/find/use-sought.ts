// What the person looks for on the start of Find jobs: the chips, which their job preferences fill
// until they change them, and the words still in the box.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Profile } from "../../shared/profile.ts";
import { useLanguage, useLocale } from "../i18n.ts";
import { partsOf, wishesOf, withWishes } from "./wishes.ts";

export interface Sought {
  readonly wishes: readonly string[];
  /** Whether the chips are those of the profile, as the person changed none. */
  readonly fromProfile: boolean;
  readonly setWishes: (wishes: readonly string[]) => void;
  readonly text: string;
  readonly setText: (text: string) => void;
  /** Why the words written last did not fit. */
  readonly trouble: "most" | "tooLong" | undefined;
  /** The chips with the parts of `more`, or undefined where they don't fit. */
  readonly join: (more: string) => readonly string[] | undefined;
}

export function useSought(): Sought {
  const { t } = useTranslation();
  const language = useLanguage();
  const locale = useLocale();
  const [text, setText] = useState("");
  const [own, setWishes] = useState<readonly string[]>();
  const [preferences, setPreferences] = useState<Profile["preferences"]>();
  const [trouble, setTrouble] = useState<Sought["trouble"]>();
  useEffect(() => {
    let left = false;
    const load = async () => {
      const profile = await window.applycalm.getProfile();
      if (!left) setPreferences(profile.preferences);
    };
    // Without them the box works all the same, and My profile says what is wrong.
    load().catch((error: unknown) => window.reportError(error));
    return () => {
      left = true;
    };
  }, []);
  const wishes = own ?? wishesOf(preferences, { t, language, locale });
  const join = (more: string) => {
    const all = withWishes(wishes, partsOf(more));
    setTrouble(typeof all === "string" ? all : undefined);
    return typeof all === "string" ? undefined : all;
  };
  const fromProfile = own === undefined && wishes.length > 0;
  return { wishes, fromProfile, setWishes, text, setText, trouble, join };
}
