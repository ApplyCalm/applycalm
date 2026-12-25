import type { TFunction } from "i18next";
import type { AccountLimits } from "../../../shared/limits.ts";
import { daysLong, type Locale, minutesLong, percent } from "../../format.ts";
import { whenWords } from "../../when-words.ts";

const DAY = 24 * 60;

type Window = AccountLimits["windows"][number];

/** The limits that still count at `now`, as one past its reset starts over at a use no one told. */
export const windowsAt = (windows: readonly Window[], now: Date): readonly Window[] =>
  windows.filter(({ resetsAt }) => resetsAt === undefined || new Date(resetsAt) > now);

/** One limit in words, such as "Every 5 hours: 62% used. Resets at 5:00 PM." */
export function limitWords(t: TFunction, window: Window, locale: Locale, now: Date): string {
  const { minutes, usedPercent, resetsAt } = window;
  const used = percent(usedPercent / 100, locale);
  const length =
    minutes === null
      ? undefined
      : minutes % DAY === 0
        ? daysLong(minutes / DAY, locale)
        : minutesLong(minutes, locale);
  const says =
    length === undefined ? t("limits.used", { used }) : t("limits.usedEvery", { length, used });
  if (resetsAt === undefined) return says;
  const { when } = whenWords(t, new Date(resetsAt), now, locale);
  return `${says} ${t("limits.windowResets", { when })}`;
}
