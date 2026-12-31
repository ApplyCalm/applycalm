import type { NeedLine } from "@applycalm/core/phone-link/need-lines";
import type { TFunction } from "i18next";

/** What each line asks of the person, in the words of the app. The lock screen says them too. */
export function needTexts(t: TFunction): Readonly<Record<NeedLine, string>> {
  return {
    question: t("needs.question"),
    site: t("needs.site"),
    otherSite: t("job.site"),
    fit: t("needs.fit"),
    cvChanges: t("needs.cvChanges"),
    helper: t("needs.helper"),
    form: t("needs.form"),
    refill: t("needs.refill"),
    siteAgain: t("needs.siteAgain"),
    approval: t("needs.approval"),
    ready: t("needs.ready"),
    emailMade: t("needs.emailMade"),
    packMade: t("needs.packMade"),
    agent: t("needs.agent"),
    failed: t("needs.failed"),
    next: t("needs.next"),
    onComputer: t("needs.onComputer"),
  };
}
