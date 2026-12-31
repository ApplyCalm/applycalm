// The words of the lock screen's status, in the language of the phone's app.
import type { LockScreenWords } from "@applycalm/core/phone-link/lock-screen";
import type { TFunction } from "i18next";
import { isRightToLeft, type Language } from "../languages.ts";

export function lockScreenWords(
  language: Language,
  t: TFunction,
  says: LockScreenWords["says"],
): LockScreenWords {
  return {
    fromRight: isRightToLeft(language),
    says,
    newApplication: t("needs.newApplication"),
    working: t("applications.working"),
    needsName: (name) => t("lockScreen.needsName", { name }),
    worksName: (name) => t("lockScreen.worksName", { name }),
    needs: (count) => t("lockScreen.needs", { count, n: String(count) }),
    works: (count) => t("lockScreen.works", { count, n: String(count) }),
    more: (count) => t("lockScreen.more", { count, n: String(count) }),
    old: t("lockScreen.old"),
  };
}
