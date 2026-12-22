// The words and icons of statuses, routes and the agent's steps. Each key is written out, so the
// message check can find it (rule 23).
import type { TFunction } from "i18next";
import {
  Archive,
  BadgeCheck,
  CalendarDays,
  CircleAlert,
  CheckCheck,
  CircleDashed,
  ClipboardCheck,
  Inbox,
  type LucideIcon,
} from "lucide-react";
import type { FeedItem, Route, Status, Step } from "../preview/model.ts";

export function statusWord(t: TFunction, status: Status): string {
  const words: Record<Status, string> = {
    inbox: t("status.inbox"),
    inProgress: t("status.inProgress"),
    needsYou: t("status.needsYou"),
    ready: t("status.ready"),
    applied: t("status.applied"),
    interview: t("status.interview"),
    offer: t("status.offer"),
    archived: t("status.archived"),
  };
  return words[status];
}

/** Every status, in the order of the Applications list's groups (DESIGN.md). */
export const STATUSES: readonly Status[] = [
  "needsYou",
  "ready",
  "inProgress",
  "inbox",
  "applied",
  "interview",
  "offer",
  "archived",
];

const MARKS: Record<Status, { readonly icon: LucideIcon; readonly tone: string }> = {
  inbox: { icon: Inbox, tone: "text-ink-muted" },
  inProgress: { icon: CircleDashed, tone: "text-ink-muted" },
  needsYou: { icon: CircleAlert, tone: "text-attention" },
  ready: { icon: ClipboardCheck, tone: "text-accent" },
  // Not a paper plane: an icon that points would have to turn round in Arabic.
  applied: { icon: CheckCheck, tone: "text-success" },
  interview: { icon: CalendarDays, tone: "text-ink-muted" },
  offer: { icon: BadgeCheck, tone: "text-success" },
  archived: { icon: Archive, tone: "text-ink-muted" },
};

/** A status's icon, and its colour class. Colour only adds to the word (DESIGN.md, Colours). */
export function statusMark(status: Status): { readonly icon: LucideIcon; readonly tone: string } {
  return MARKS[status];
}

/** A CV's language, named in the app's language. */
export function languageName(t: TFunction, language: "en" | "ar"): string {
  const names = { en: t("cvs.english"), ar: t("cvs.arabic") };
  return names[language];
}

/** A CV's language by name: English and Arabic from the message files, any other by its code. */
export function cvLanguageName(t: TFunction, code: string): string {
  return code === "en" || code === "ar" ? languageName(t, code) : code;
}

export function routeWord(t: TFunction, route: Route): string {
  const words: Record<Route, string> = {
    site: t("route.site"),
    board: t("route.board"),
    email: t("route.email"),
  };
  return words[route];
}

/** What a site card asks and the answers it takes, about the employer's site or a job board. */
export function siteWords(t: TFunction, item: Extract<FeedItem, { readonly kind: "site" }>) {
  if (item.board)
    return {
      question: t("site.boardQuestion"),
      confirm: t("site.boardConfirm"),
      reject: t("site.boardReject"),
      confirmed: t("site.boardConfirmed"),
      refused: t("site.boardRefused"),
    };
  return {
    question: t("site.question"),
    confirm: t("site.confirm"),
    reject: t("site.reject"),
    confirmed: t("site.confirmed"),
    refused: t("site.refused"),
  };
}

export function stepWords(t: TFunction, step: Step): string {
  const words: Record<Step, string> = {
    foundJob: t("feed.foundJob"),
    openedJob: t("feed.openedJob"),
    readJob: t("feed.readJob"),
    foundApplyPage: t("feed.foundApplyPage"),
    foundBoardForm: t("feed.foundBoardForm"),
    readProfile: t("feed.readProfile"),
    comparedFit: t("feed.comparedFit"),
    wroteCv: t("feed.wroteCv"),
    savedPdf: t("feed.savedPdf"),
    openedForm: t("feed.openedForm"),
    filledContact: t("feed.filledContact"),
    filledFields: t("feed.filledFields"),
    attachedCv: t("feed.attachedCv"),
    filledHistory: t("feed.filledHistory"),
    usedSaved: t("feed.usedSaved"),
    checkedForm: t("feed.checkedForm"),
    stoppedBeforeSubmit: t("feed.stoppedBeforeSubmit"),
    filling: t("feed.filling"),
  };
  return words[step];
}
