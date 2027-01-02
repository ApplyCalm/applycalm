// What Background activity offers and says on each system. A rule that a system cannot follow is
// neither offered nor spoken of there: Windows tells nothing of its energy saver (low-power.ts).
import type { TFunction } from "i18next";
import {
  type BackgroundChoice,
  type BackgroundRules,
  type Profile,
  PROFILES,
  rulesOf,
  sameRules,
} from "../../shared/background.ts";
import { daysLong, type Locale } from "../format.ts";
import { onMac, onWindows } from "../shortcuts.ts";

export type System = "mac" | "windows" | "other";

export const systemHere = (): System => (onMac() ? "mac" : onWindows() ? "windows" : "other");

export const tellsLowPower = (system: System): boolean => system !== "windows";

/** `rules` as they work on `system`. */
const workingOn = (rules: BackgroundRules, system: System): BackgroundRules =>
  tellsLowPower(system) ? rules : { ...rules, lowPower: false };

/** The profiles that differ on `system`. Without low power mode, Performance does as Balanced. */
export const profilesOn = (system: System): readonly Profile[] =>
  tellsLowPower(system) ? PROFILES : ["balanced", "battery-saver"];

/** The profile that works as `choice` on `system`, or the person's own rules. */
export function heldOn(choice: BackgroundChoice, system: System): Profile | "own" {
  const rules = workingOn(rulesOf(choice), system);
  return (
    profilesOn(system).find((name) => sameRules(workingOn(rulesOf(name), system), rules)) ?? "own"
  );
}

/** How often a job is checked, as the choice that sets it. */
export function oftenWords(
  t: TFunction,
  days: BackgroundRules["checkDays"],
  locale: Locale,
): string {
  if (days === 0) return t("settings.background.onlyOpened");
  if (days === 1) return t("settings.background.everyDay");
  return t("settings.background.everyDays", { days: daysLong(days, locale) });
}

/** `rules` written out, such as "Every 3 days. Waits while low power mode is on." */
export function rulesInWords(
  t: TFunction,
  rules: BackgroundRules,
  system: System,
  locale: Locale,
): string {
  const { locked, lowPower, battery, checkDays } = workingOn(rules, system);
  const often = oftenWords(t, checkDays, locale);
  const waits = [
    ...(locked ? [t("settings.background.whileLocked")] : []),
    ...(lowPower ? [t("settings.background.whileLowPower")] : []),
    ...(battery ? [t("settings.background.whileBattery")] : []),
  ];
  // A job checked only as its application opens is never held back.
  if (checkDays === 0 || waits.length === 0) return t("settings.background.rules", { often });
  const list = new Intl.ListFormat(locale, { type: "disjunction" }).format(waits);
  return t("settings.background.rulesWaiting", { often, waits: list });
}
