// The texts of the lock screen's status, in the language of the phone's app. Its computer gets them
// too, so the status reads the same once the app is closed.
import { NAME, COUNT, type LockScreenTexts } from "@applycalm/core/phone-link/lock-screen-texts";
import type { TFunction } from "i18next";
import { isRightToLeft, type Language } from "../languages.ts";

/** A count for each plural form that one of the app's languages has. */
const COUNTS = [0, 1, 2, 3, 11, 100] as const;

export function lockScreenTexts(
  language: Language,
  t: TFunction,
  says: LockScreenTexts["says"],
): LockScreenTexts {
  const rules = new Intl.PluralRules(language);
  const forms = (text: (count: number) => string): LockScreenTexts["needs"] => ({
    other: text(100),
    ...Object.fromEntries(COUNTS.map((count) => [rules.select(count), text(count)])),
  });
  return {
    fromRight: isRightToLeft(language),
    newApplication: t("needs.newApplication"),
    working: t("applications.working"),
    old: t("lockScreen.old"),
    needsName: t("lockScreen.needsName", { name: NAME }),
    worksName: t("lockScreen.worksName", { name: NAME }),
    needs: forms((count) => t("lockScreen.needs", { count, n: COUNT })),
    works: forms((count) => t("lockScreen.works", { count, n: COUNT })),
    more: forms((count) => t("lockScreen.more", { count, n: COUNT })),
    says,
  };
}
