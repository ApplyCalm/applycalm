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

/** The person's job preferences as wishes: the role, the place and the pay. */
export function wishesOf(
  preferences: Preferences | undefined,
  { t, language, locale }: Tongue,
): readonly string[] {
  if (preferences === undefined) return [];
  const { roles, places, remote, salary } = preferences;
  const pay = salary && salaryText(t, locale, salary);
  return [
    ...anyOf(roles, language),
    ...anyOf([...places, ...(remote ? [t("findJobs.remote")] : [])], language),
    ...(pay === undefined ? [] : [pay]),
  ];
}
