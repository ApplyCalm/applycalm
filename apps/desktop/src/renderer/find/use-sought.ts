// What the person looks for on the start of Find jobs: the chips of their profile's job
// preferences, those they add, and the words still in the box.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Profile } from "../../shared/profile.ts";
import { useLanguage, useLocale } from "../i18n.ts";
import { chipsOf, partsOf, type SoughtChip, withWishes } from "./wishes.ts";

export interface Sought {
  readonly chips: readonly SoughtChip[];
  /** Switches a chip of the profile, and takes off one the person added. */
  readonly press: (chip: SoughtChip) => void;
  /** Adds the parts of `more`, and says whether they fit. */
  readonly add: (more: string) => boolean;
  readonly text: string;
  readonly setText: (text: string) => void;
  /** Why the words written last did not fit. */
  readonly trouble: "most" | "tooLong" | undefined;
  /** What to look for: the chips that are on and the words in the box, or undefined if too much. */
  readonly all: () => readonly string[] | undefined;
  /** Whether the profile holds nothing yet to compare a job with. */
  readonly noWork: boolean;
}

/** The profile, or undefined until it is read. */
function useProfile(): Profile | undefined {
  const [profile, setProfile] = useState<Profile>();
  useEffect(() => {
    let left = false;
    const load = async () => {
      const read = await window.applycalm.getProfile();
      if (!left) setProfile(read);
    };
    // Without it the box works all the same, and My profile says what is wrong.
    load().catch((error: unknown) => window.reportError(error));
    return () => {
      left = true;
    };
  }, []);
  return profile;
}

const isEmpty = ({ jobs, others, studies, certifications, skills }: Profile): boolean =>
  [jobs, others, studies, certifications, skills].every(({ length }) => length === 0);

export function useSought(): Sought {
  const { t } = useTranslation();
  const language = useLanguage();
  const locale = useLocale();
  const profile = useProfile();
  const [text, setText] = useState("");
  const [own, setOwn] = useState<readonly string[]>([]);
  const [switched, setSwitched] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [trouble, setTrouble] = useState<Sought["trouble"]>();
  const said = { own, writes: text.trim() !== "", switched };
  const chips = chipsOf(profile?.preferences, { t, language, locale }, said);
  const join = (more: string) => {
    const on = chips.filter((chip) => chip.on).map((chip) => chip.text);
    const all = withWishes(on, partsOf(more));
    setTrouble(typeof all === "string" ? all : undefined);
    return typeof all === "string" ? undefined : all;
  };
  const turn = (names: readonly string[], on: boolean) =>
    setSwitched((now) => new Map([...now, ...names.map((name) => [name, on] as const)]));
  return {
    chips,
    press: ({ text: name, kind, on }) => {
      setTrouble(undefined);
      if (kind === "own") setOwn(own.filter((each) => each !== name));
      else turn([name], !on);
    },
    add: (more) => {
      if (join(more) === undefined) return false;
      const parts = partsOf(more);
      setOwn([...new Set([...own, ...parts])]);
      // One of the profile's own that the person writes once more is one they want.
      turn(parts, true);
      return true;
    },
    text,
    setText,
    trouble,
    all: () => join(text),
    noWork: profile !== undefined && isEmpty(profile),
  };
}
