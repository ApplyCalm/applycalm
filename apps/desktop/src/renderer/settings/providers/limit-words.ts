import type { TFunction } from "i18next";
import type { AccountLimits } from "../../../shared/limits.ts";
import { clock, dayAndClock, daysLong, type Locale, minutesLong, percent } from "../../format.ts";

const DAY = 24 * 60;

type Window = AccountLimits["windows"][number];

/** One limit in words, such as "Limit for 5 hours: 62% used. Resets at 5:00 PM." */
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
    length === undefined ? t("limits.used", { used }) : t("limits.usedOf", { length, used });
  if (resetsAt === undefined) return says;
  const at = new Date(resetsAt);
  const resets =
    at.toDateString() === now.toDateString()
      ? t("limits.windowResetsAt", { time: clock(at, locale) })
      : t("limits.windowResetsOn", { time: dayAndClock(at, locale) });
  return `${says} ${resets}`;
}
