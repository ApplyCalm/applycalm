// The words of what happened on an application of another computer. Each says who did it, as the
// person's own steps stand among the agent's here.
import type { PastStep } from "@applycalm/core/phone-link/job";
import type { TFunction } from "i18next";

/** The words for `what`, or undefined for one this app does not know, which is passed over. */
export function pastWord(t: TFunction, what: string): string | undefined {
  const words: Readonly<Record<PastStep, string>> = {
    foundJob: t("other.past.foundJob"),
    openedJob: t("other.past.openedJob"),
    readJob: t("other.past.readJob"),
    foundApplyPage: t("other.past.foundApplyPage"),
    foundBoardForm: t("other.past.foundBoardForm"),
    siteConfirmed: t("other.past.siteConfirmed"),
    siteRefused: t("other.past.siteRefused"),
    boardConfirmed: t("other.past.boardConfirmed"),
    boardRefused: t("other.past.boardRefused"),
    notPortal: t("other.past.notPortal"),
    framedConfirmed: t("other.past.framedConfirmed"),
    framedRefused: t("other.past.framedRefused"),
    choseCv: t("other.past.choseCv"),
    wroteCv: t("other.past.wroteCv"),
    askedCvChanges: t("other.past.askedCvChanges"),
    savedCv: t("other.past.savedCv"),
    filled: t("other.past.filled"),
    attachedCv: t("other.past.attachedCv"),
    answered: t("other.past.answered"),
    leftBlank: t("other.past.leftBlank"),
    ready: t("other.past.ready"),
    arrived: t("other.past.arrived"),
    markedApplied: t("other.past.markedApplied"),
  };
  return new Map(Object.entries(words)).get(what);
}
