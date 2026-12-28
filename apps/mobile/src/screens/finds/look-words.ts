// What a search for jobs does now, how its last work ended and when that was, as a row of the list
// and its own page say it. The words of the desktop are its own (tests/words.test.ts).
import type { LookNow, PhoneLook } from "@applycalm/core/phone-link/find-jobs";
import type { TFunction } from "i18next";
import { dayNumber } from "../../ago.ts";
import type { ListedLook } from "../../finds/look-list.ts";
import { isAtWork } from "../../finds/told.ts";
import { isolated, joined } from "../../isolated.ts";
import type { Language } from "../../languages.ts";
import { LOCALE } from "../../when.ts";

export interface Now {
  /** The day today, by the computer's clock where it names one. */
  readonly now: number;
  readonly language: Language;
}

/** When a search was looked at last, by the day. */
export function lookedWords(t: TFunction, at: string | null, { now, language }: Now): string {
  if (at === null) return t("findJobs.notYet");
  const then = Date.parse(at);
  const days = dayNumber(now) - dayNumber(then);
  if (days <= 0) return t("finds.lookedToday");
  if (days === 1) return t("finds.lookedYesterday");
  const sameYear = new Date(then).getFullYear() === new Date(now).getFullYear();
  const date = new Intl.DateTimeFormat(LOCALE[language], {
    day: "numeric",
    month: "long",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(then);
  return t("finds.lookedOn", { date });
}

export interface Standing {
  readonly how: "works" | "needsYou" | "cut";
  readonly text: string;
}

const atWork = (now: LookNow): boolean => isAtWork({ now });

/** What a row says over when it was looked at: that it works, waits or stopped early, if it does. */
export function rowStands(t: TFunction, look: ListedLook): Standing | undefined {
  const { now, missed, early } = look;
  if (atWork(now)) return { how: "works", text: t("findJobs.atWork") };
  if (now === "asks") return { how: "needsYou", text: t("findJobs.needsYes") };
  if (missed > 0)
    return {
      how: "needsYou",
      text: t("findAgain.needsLook", { count: missed, n: String(missed) }),
    };
  return now === "cut" || early ? { how: "cut", text: t("findJobs.cutShort") } : undefined;
}

/** Where a search was read, and when. */
export function rowLooked(t: TFunction, look: ListedLook, now: Now): string {
  const { site, lookedAt, pages, read } = look;
  if (site === null)
    return pages === 0
      ? t("findJobs.notYet")
      : t("findPages.toLookAt", { count: pages, n: String(pages) });
  const when = lookedWords(t, lookedAt, now);
  return read > 1 ? when : joined([site, when], now.language);
}

/** What the computer does for the search now, while it is at work. */
export function worksWords(t: TFunction, look: PhoneLook): string {
  const { opening, now, site: host, at, of, counts } = look;
  const site = isolated(host ?? "");
  if (opening === true) return t("findAgain.opening");
  if (now === "searching") return t("findPages.searching");
  if (now === "comparing" && look.goesOn === null && counts.open > 0)
    return t("findJobs.look.judging", { count: counts.open, n: String(counts.open) });
  if (now === "comparing") return t("findJobs.look.readingLast", { site });
  if (at === null || of === null) return t("findJobs.look.reading", { site });
  return of === 1
    ? t("findAgain.lookingAt", { site })
    : t("findAgain.lookingPage", { at: String(at), of: String(of) });
}

export interface Ended {
  readonly title: string;
  readonly help?: string;
  /** The person goes on at the computer. */
  readonly there?: true;
}

/** Why a phone's Look again read nothing. A later computer can send a word this phone does not know. */
function refusedWords(t: TFunction, refused: string): Ended {
  const title = t("finds.notLooked");
  if (refused === "needsYes") return { title, help: t("finds.needsYes"), there: true };
  if (refused === "signIn") return { title, help: t("finds.signIn"), there: true };
  if (refused === "busy") return { title, help: t("finds.busyThere") };
  if (refused === "away") return { title, help: t("finds.away") };
  if (refused === "noTab") return { title, help: t("finds.trouble.noTab"), there: true };
  if (refused === "notOpened") return { title, help: t("finds.trouble.notOpened") };
  return { title, help: t("finds.failed") };
}

function limitWords(t: TFunction, resetsAt: string | null, { now, language }: Now): string {
  if (resetsAt === null) return t("finds.limit");
  const at = Date.parse(resetsAt);
  if (at <= now) return t("finds.limitOver");
  const sameDay = dayNumber(at) === dayNumber(now);
  const when = new Intl.DateTimeFormat(LOCALE[language], {
    hour: "numeric",
    minute: "2-digit",
    ...(sameDay ? {} : { day: "numeric", month: "long" }),
  }).format(at);
  return t("finds.limitAt", { when });
}

/** Why the last work gave less than asked. */
function problemWords(t: TFunction, look: PhoneLook, now: Now): Ended | undefined {
  const { problem, resetsAt } = look;
  if (look.now === "asks")
    return { title: t("findJobs.needsYes"), help: t("finds.provider"), there: true };
  if (problem === "usageLimit")
    return { title: t("finds.limitTitle"), help: limitWords(t, resetsAt, now) };
  if (problem === "noProfile")
    return { title: t("findJobs.state.noProfileTitle"), help: t("finds.noProfile"), there: true };
  if (problem === "noList")
    return { title: t("finds.noList"), help: t("finds.noListHelp"), there: true };
  if (look.now === "noPages")
    return { title: t("finds.noPages"), help: t("finds.noPagesHelp"), there: true };
  if (look.now !== "cut") return undefined;
  if (problem === null)
    return { title: t("findJobs.state.stoppedTitle"), help: t("finds.stopped") };
  return { title: t("findJobs.cutShort"), help: t("finds.cut") };
}

/** Why the reading of the last list ended before its end, for no press of the person's here. */
function earlyWords(t: TFunction, goesOn: string | null): Ended | undefined {
  if (goesOn === "signIn")
    return { title: t("findJobs.state.signInTitle"), help: t("finds.signIn"), there: true };
  if (goesOn === "taken" || goesOn === "away")
    return { title: t("finds.taken"), help: t("finds.away") };
  return undefined;
}

/** What stands after the jobs where the list may go on, which only the computer can read. */
export function endWords(t: TFunction, { goesOn }: Pick<PhoneLook, "goesOn">): string | undefined {
  if (goesOn === "byHand" || goesOn === "empty") return t("finds.byHand");
  return goesOn === "more" ? t("finds.more") : undefined;
}

/** What the person has to know of how the last work ended, or nothing where the list says it all. */
export function endedWords(t: TFunction, look: PhoneLook, now: Now): Ended | undefined {
  if (isAtWork(look)) return undefined;
  // The page with no yes says so itself, with what the person does about it.
  if (look.refused === "needsYes" && look.missed.length > 0) return undefined;
  if (look.refused !== undefined) return refusedWords(t, look.refused);
  return problemWords(t, look, now) ?? earlyWords(t, look.goesOn);
}

/** What the last look again found, in a line, or nothing where it was none. */
export function newsWords(t: TFunction, look: PhoneLook): string | undefined {
  const { round, jobs } = look;
  if (round === undefined || round.read === 0 || isAtWork(look)) return undefined;
  const fresh = jobs.filter((job) => job.fresh && !job.no).length;
  if (fresh > 0)
    return round.whole
      ? t("findAgain.new", { count: fresh, n: String(fresh) })
      : t("findAgain.newSoFar", { count: fresh, n: String(fresh) });
  return round.whole ? t("finds.nothingNew") : t("findAgain.noneSoFar");
}

/** Why a page was not read, with what the person does about it. */
export function missedWords(t: TFunction, why: PhoneLook["missed"][number]["why"]): string {
  const words: Readonly<Record<typeof why, string>> = {
    signIn: t("finds.trouble.signIn"),
    needsYes: t("finds.trouble.needsYes"),
    notOpened: t("finds.trouble.notOpened"),
    noTab: t("finds.trouble.noTab"),
    unreadable: t("finds.trouble.unreadable"),
    private: t("finds.trouble.private"),
    noList: t("finds.trouble.noList"),
  };
  return words[why];
}
