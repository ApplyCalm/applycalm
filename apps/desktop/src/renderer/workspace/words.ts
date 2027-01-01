// The words and icons of statuses, routes and the agent's steps. Each key is written out, so the
// message check can find it (rule 23).
import type { TFunction } from "i18next";
import {
  Archive,
  BadgeCheck,
  Building2,
  CalendarDays,
  CircleAlert,
  CheckCheck,
  CircleDashed,
  ClipboardCheck,
  Inbox,
  Landmark,
  LayoutList,
  type LucideIcon,
  Mail,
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
  inProgress: { icon: CircleDashed, tone: "text-progress" },
  needsYou: { icon: CircleAlert, tone: "text-attention" },
  ready: { icon: ClipboardCheck, tone: "text-ready" },
  // Not a paper plane: an icon that points would have to turn round in Arabic.
  applied: { icon: CheckCheck, tone: "text-success" },
  interview: { icon: CalendarDays, tone: "text-interview" },
  offer: { icon: BadgeCheck, tone: "text-success" },
  archived: { icon: Archive, tone: "text-ink-muted" },
};

/** A status's icon, and its colour class. Colour only adds to the word (DESIGN.md, Colours). */
export function statusMark(status: Status): { readonly icon: LucideIcon; readonly tone: string } {
  return MARKS[status];
}

/** Each route's icon, in its own hue as lines alone, so a row's status stands out over it. */
export const ROUTES: Record<Route, { readonly icon: LucideIcon; readonly look: string }> = {
  site: { icon: Building2, look: "text-hue-sky" },
  board: { icon: LayoutList, look: "text-hue-indigo" },
  email: { icon: Mail, look: "text-hue-green" },
  portal: { icon: Landmark, look: "text-hue-teal" },
};

export function routeWord(t: TFunction, route: Route): string {
  const words: Record<Route, string> = {
    site: t("route.site"),
    board: t("route.board"),
    email: t("route.email"),
    portal: t("route.portal"),
  };
  return words[route];
}

/** What a site card asks and the answers it takes, about the employer's site, a portal, a board or a frame. */
export function siteWords(t: TFunction, item: Extract<FeedItem, { readonly kind: "site" }>) {
  if (item.portal)
    return {
      question: t("site.portalQuestion"),
      confirm: t("site.portalNotOne"),
      reject: t("site.boardReject"),
      confirmed: t("site.portalNone"),
      refused: t("site.boardRefused"),
    };
  if (item.board)
    return {
      question: t("site.boardQuestion"),
      confirm: t("site.boardConfirm"),
      reject: t("site.boardReject"),
      confirmed: t("site.boardConfirmed"),
      refused: t("site.boardRefused"),
    };
  if (item.framed)
    return {
      question: t("site.framedQuestion"),
      confirm: t("site.framedConfirm"),
      reject: t("site.framedReject"),
      confirmed: t("site.framedConfirmed"),
      refused: t("site.framedRefused"),
    };
  return {
    question: t("site.question"),
    confirm: t("site.confirm"),
    reject: t("site.reject"),
    confirmed: t("site.confirmed"),
    refused: t("site.refused"),
  };
}

/** How the hold of a form ended, and when, or nothing while the form waits. */
export function heldEnd(t: TFunction, item: Extract<FeedItem, { readonly kind: "held" }>) {
  const { sent, notSent, noAnswer, site } = item;
  if (sent) return { how: "sent", at: sent, words: t("feed.heldSent", { site }) } as const;
  if (notSent)
    return { how: "notSent", at: notSent, words: t("feed.heldNotSent", { site }) } as const;
  if (noAnswer)
    return { how: "noAnswer", at: noAnswer, words: t("feed.heldNoAnswer", { site }) } as const;
  return undefined;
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
    approvedOwnCv: t("feed.approvedOwnCv"),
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
