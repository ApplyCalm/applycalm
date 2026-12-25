import type { TFunction } from "i18next";
import type { AccountLimits } from "../../../shared/limits.ts";
import { daysLong, type Locale, minutesLong, percent } from "../../format.ts";
import { whenWords } from "../../when-words.ts";

const DAY = 24 * 60;

type Told = AccountLimits["windows"][number];
type Window = Omit<Told, "heardAt">;

/** The limits that still count at `now`, as one past its reset starts over at a use no one told. */
export const windowsAt = <One extends Window>(windows: readonly One[], now: Date): readonly One[] =>
  windows.filter(({ resetsAt }) => resetsAt === undefined || new Date(resetsAt) > now);

/** One limit in words, such as "Every 5 hours: 62% used. Resets at 5:00 PM." */
export function limitWords(t: TFunction, window: Window, locale: Locale, now: Date): string {
  const { minutes, usedPercent, resetsAt } = window;
  // Rounded down, as 100% is for a limit that is reached.
  const used = percent(Math.floor(usedPercent) / 100, locale);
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

/** When the limits were told of: once for `all` of them, or for `each` when the times differ. */
export function heardWords(
  t: TFunction,
  windows: readonly Told[],
  locale: Locale,
  now: Date,
): { readonly all?: string; readonly each?: readonly string[] } {
  const points = windows.map(({ heardAt }) => whenWords(t, new Date(heardAt), now, locale).point);
  const [point] = points;
  if (point !== undefined && points.every((one) => one === point))
    return { all: t("limits.asOf", { point }) };
  return { each: points.map((one) => t("limits.asOfEach", { point: one })) };
}
