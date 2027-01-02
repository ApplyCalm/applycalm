// The words of what happened on an application: the desktop's own for a step of the agent. What the
// person did says so, since here it stands among the agent's steps.
import type { PastStep } from "@applycalm/core/phone-link/job";
import type { TFunction } from "i18next";

/** The words for `what`, or undefined for one this phone does not know, which is passed over. */
export function pastWords(t: TFunction, what: string): string | undefined {
  const words: Readonly<Record<PastStep, string>> = {
    foundJob: t("feed.foundJob"),
    openedJob: t("feed.openedJob"),
    readJob: t("feed.readJob"),
    foundApplyPage: t("feed.foundApplyPage"),
    foundBoardForm: t("feed.foundBoardForm"),
    siteConfirmed: t("job.past.siteConfirmed"),
    siteRefused: t("job.past.siteRefused"),
    boardConfirmed: t("job.past.boardConfirmed"),
    boardRefused: t("job.past.boardRefused"),
    notPortal: t("job.past.notPortal"),
    framedConfirmed: t("job.past.framedConfirmed"),
    framedRefused: t("job.past.framedRefused"),
    choseCv: t("job.past.choseCv"),
    wroteCv: t("feed.wroteCv"),
    askedCvChanges: t("job.past.askedCvChanges"),
    savedCv: t("job.past.savedCv"),
    filled: t("feed.filledFields"),
    attachedCv: t("feed.attachedCv"),
    answered: t("job.past.answered"),
    leftBlank: t("job.past.leftBlank"),
    ready: t("feed.stoppedBeforeSubmit"),
    arrived: t("job.past.arrived"),
    markedApplied: t("job.past.markedApplied"),
  };
  return new Map(Object.entries(words)).get(what);
}
