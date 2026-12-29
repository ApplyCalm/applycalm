// What the person looks for, in short parts of their own words: from the box they write in, and
// from the job preferences of their profile.
import type { Preferences } from "@applycalm/core/preferences";
import type { TFunction } from "i18next";
import { WISH_MAX, WISHES_MAX } from "../../shared/find-jobs.ts";
import type { Language } from "../../shared/settings.ts";
import { either, type Locale } from "../format.ts";
import { salaryText } from "../profile/salary-words.ts";

/** The parts of `text`. A comma inside a number of any script, as in 70,000, parts nothing. */
export const partsOf = (text: string): readonly string[] =>
  text
    .split(/[\r\n;؛、]+|(?<!\p{Nd})[,،，]|[,،，](?!\p{Nd})/u)
    .map((part) => part.trim())
    .filter((part) => part !== "");

/** `more` after `wishes`, each once, or why it does not fit. */
export function withWishes(
  wishes: readonly string[],
  more: readonly string[],
): readonly string[] | "most" | "tooLong" {
  if (more.some((part) => part.length > WISH_MAX)) return "tooLong";
  const all = [...new Set([...wishes, ...more])];
  return all.length > WISHES_MAX ? "most" : all;
}

/**
 * What the chips that are on and the words still in the box look for. The person's own words come
 * first, as a search is named by them.
 */
export function soughtIn(chips: readonly SoughtChip[], written: string) {
  const on = (own: boolean) =>
    chips.filter((chip) => chip.on && (chip.kind === "own") === own).map(({ text }) => text);
  return withWishes([], [...partsOf(written), ...on(true), ...on(false)]);
}

export interface Tongue {
  readonly t: TFunction;
  readonly language: Language;
  readonly locale: Locale;
}

/** As many of `names` as one wish holds, any of which will do. */
function anyOf(names: readonly string[], language: Language): readonly string[] {
  const fits = names.findLastIndex(
    (_name, last) => either(names.slice(0, last + 1), language).length <= WISH_MAX,
  );
  return fits < 0 ? [] : [either(names.slice(0, fits + 1), language)];
}

/** A thing the person looks for, and which part of their profile it is, or their `own` words. */
export interface SoughtChip {
  readonly text: string;
  readonly kind: "role" | "place" | "pay" | "own";
  /** One switched off stays in view, and one press puts it back. */
  readonly on: boolean;
}

/** The person's job preferences as wishes: the role, the place and the pay. */
function preferred(
  preferences: Preferences | undefined,
  { t, language, locale }: Tongue,
): readonly Pick<SoughtChip, "text" | "kind">[] {
  if (preferences === undefined) return [];
  const { roles, places, remote, salary } = preferences;
  const pay = salary && salaryText(t, locale, salary);
  const place = anyOf([...places, ...(remote ? [t("findJobs.remote")] : [])], language);
  const all = [
    ...anyOf(roles, language).map((text) => ({ text, kind: "role" as const })),
    ...place.map((text) => ({ text, kind: "place" as const })),
    ...(pay === undefined ? [] : [{ text: pay, kind: "pay" as const }]),
  ];
  // A role and a place can be the same words, as "Remote", which one chip says.
  return all.filter(({ text }, at) => all.findIndex((each) => each.text === text) === at);
}

export const wishesOf = (preferences: Preferences | undefined, tongue: Tongue): readonly string[] =>
  preferred(preferences, tongue).map(({ text }) => text);

interface Said {
  readonly own: readonly string[];
  /** Whether the person writes what they look for, which then says the role and the place. */
  readonly writes: boolean;
  /** The chips of the profile the person switched themselves. */
  readonly switched: ReadonlyMap<string, boolean>;
}

/** The chips of the profile, each on or off, and those the person added. */
export function chipsOf(
  preferences: Preferences | undefined,
  tongue: Tongue,
  { own, writes, switched }: Said,
): readonly SoughtChip[] {
  const profile = preferred(preferences, tongue).map((chip) => ({
    ...chip,
    on: switched.get(chip.text) ?? !(writes && chip.kind !== "pay"),
  }));
  const more = own.filter((text) => !profile.some((chip) => chip.text === text));
  return [...profile, ...more.map((text) => ({ text, kind: "own" as const, on: true }))];
}
