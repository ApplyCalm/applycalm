// What a search for jobs does now, how its last work ended and when that was, as a row of the list
// and its own page say it. The words of the desktop are its own (tests/words.test.ts).
import type { LookNow, PhoneLook } from "@applycalm/core/phone-link/find-jobs";
import type { TFunction } from "i18next";
import { dayNumber } from "../../ago.ts";
import type { ListedLook } from "../../finds/look-list.ts";
import type { LookShown } from "../../finds/open-look.ts";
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

/** Where a search was read, and when. The jobs of followed employers are of no page. */
export function rowLooked(t: TFunction, look: ListedLook, now: Now): string {
  const { site, lookedAt, pages, read } = look;
  if (site === null && lookedAt === null)
    return pages === 0
      ? t("findJobs.notYet")
      : t("findPages.toLookAt", { count: pages, n: String(pages) });
  const when = lookedWords(t, lookedAt, now);
  return site === null || read > 1 ? when : joined([site, when], now.language);
}

/** What the computer does for the search now, while it is at work. */
export function worksWords(t: TFunction, look: PhoneLook): string {
  const { opening, now, site: host, at, of, counts } = look;
  const site = isolated(host ?? "");
  if (opening === true) return t("findAgain.opening");
  if (now === "searching") return t("findPages.searching");
  if (now === "comparing" && (host === null || (look.goesOn === null && counts.open > 0)))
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
  /** The person goes on in My profile, on this phone. */
  readonly profile?: true;
}

/** What goes on with a search: Look again here, a new web search, or the search at the computer. */
type Next = "again" | "search" | "there";

/** Look again reads the pages from before, so it is no second try at a web search. */
const nextOf = ({ again, searched }: PhoneLook): Next =>
  searched ? "search" : again ? "again" : "there";

/** What the person does once they changed something first. */
const thenWords = (t: TFunction, next: Next): string =>
  next === "again"
    ? t("finds.then.again")
    : next === "search"
      ? t("finds.then.search")
      : t("finds.then.there");

/** What the person does with nothing to change first. */
const goWords = (t: TFunction, next: Next): string =>
  next === "again"
    ? t("finds.go.again")
    : next === "search"
      ? t("finds.go.search")
      : t("finds.go.there");

const thereUnless = (next: Next) => (next === "again" ? {} : { there: true as const });

/** Why a phone's Look again read nothing. A later computer can send a word this phone does not know. */
function refusedWords(t: TFunction, refused: string): Ended {
  const title = t("finds.notLooked");
  if (refused === "needsYes") return { title, help: t("finds.needsYes"), there: true };
  if (refused === "busy") return { title, help: t("finds.busyThere") };
  if (refused === "away") return { title, help: [t("finds.away"), goWords(t, "again")].join(" ") };
  return { title, help: t("finds.failed") };
}

/** When the usage limit resets, and what the person does then. */
function limitWords(t: TFunction, { resetsAt, next }: Limit, now: Now): string {
  const resets = resetWords(t, resetsAt, now);
  if (resetsAt === null) return [resets, thenWords(t, next)].join(" ");
  if (Date.parse(resetsAt) <= now.now) return [resets, goWords(t, next)].join(" ");
  return [t("finds.kept"), resets, thenWords(t, next)].join(" ");
}

/** When a usage limit resets, or that nobody said so, which null stands for. */
export function resetWords(t: TFunction, resetsAt: string | null, { now, language }: Now): string {
  if (resetsAt === null) return t("finds.limit.unknown");
  if (Date.parse(resetsAt) <= now) return t("finds.limit.over");
  const { date, time } = timeOf(resetsAt, { now, language });
  return date === undefined
    ? t("finds.limit.today", { time })
    : t("finds.limit.on", { date, time });
}

/** `when` as the phone writes it, with its date where that is not today. */
export function timeOf(when: string, { now, language }: Now) {
  const at = Date.parse(when);
  const as = (style: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(LOCALE[language], style).format(at);
  const time = as({ hour: "numeric", minute: "2-digit" });
  const today = dayNumber(at) === dayNumber(now);
  return { date: today ? undefined : as({ day: "numeric", month: "long" }), time };
}

interface Limit extends Pick<PhoneLook, "resetsAt"> {
  readonly next: Next;
}

/** What is wrong with the AI, by the computer's own word for it (its shared/import.ts). */
const AI_TROUBLE: ReadonlyMap<string, "signedOut" | "missing" | "setup" | "failed" | "noAnswer"> =
  new Map([
    ["signedOut", "signedOut"],
    ["cliSignedOut", "signedOut"],
    ["codexMissing", "missing"],
    ["cliMissing", "missing"],
    ["signInLocked", "setup"],
    ["serverName", "setup"],
    ["homeChanged", "setup"],
    ["folderUnusable", "setup"],
    ["accountFolderChanged", "setup"],
    ["openCodeEffort", "setup"],
    ["piEffort", "setup"],
    ["cliEffort", "setup"],
    ["openCodeCleanup", "failed"],
    ["openCodeFailed", "failed"],
    ["piFailed", "failed"],
    ["cliFailed", "failed"],
    ["noAnswer", "noAnswer"],
  ]);

/** Why the AI did not do its work. A later computer can send a word this phone does not know. */
function aiWords(t: TFunction, problem: string, next: Next): Ended {
  const trouble = AI_TROUBLE.get(problem);
  const then = thenWords(t, next);
  const goes = [t("finds.kept"), goWords(t, next)].join(" ");
  const there = thereUnless(next);
  if (trouble === "signedOut")
    return {
      title: t("finds.end.signedOut"),
      help: [t("finds.end.signIn"), then].join(" "),
      there: true,
    };
  if (trouble === "missing")
    return {
      title: t("finds.end.missing"),
      help: [t("finds.end.missingHelp"), then].join(" "),
      there: true,
    };
  if (trouble === "setup")
    return {
      title: t("finds.end.setup"),
      // It is at the computer already, unless the way on is here.
      help: [t("finds.end.setupHelp"), ...(next === "there" ? [] : [then])].join(" "),
      there: true,
    };
  if (trouble === "failed")
    return {
      title: t("finds.end.failed"),
      help: [goes, t("finds.end.failedHelp")].join(" "),
      ...there,
    };
  if (trouble === "noAnswer") return { title: t("finds.end.noAnswer"), help: goes, ...there };
  return { title: t("finds.end.stopped"), help: goes, ...there };
}

/** Why a web search gave no page. Only the computer searches again. */
function searchWords(t: TFunction, look: PhoneLook): Ended | undefined {
  const { problem } = look;
  if (problem === "noResults")
    return { title: t("finds.end.noResults"), help: t("finds.end.noResultsHelp"), there: true };
  if (look.now === "noPages")
    return { title: t("finds.noPages"), help: t("finds.noPagesHelp"), there: true };
  const then = thenWords(t, "search");
  if (problem === "offline")
    return {
      title: t("finds.end.offline"),
      help: [t("finds.end.offlineHelp"), then].join(" "),
      there: true,
    };
  if (problem === "noSearch")
    return {
      title: t("finds.end.noSearch"),
      help: [t("finds.end.noSearchHelp"), then].join(" "),
      there: true,
    };
  if (problem !== "searchKey") return undefined;
  return { title: t("finds.end.searchKey"), help: t("finds.end.searchKeyHelp"), there: true };
}

/** Why the last work gave less than asked. */
function problemWords(t: TFunction, look: PhoneLook, now: Now): Ended | undefined {
  const { problem, resetsAt } = look;
  const next = nextOf(look);
  if (look.now === "asks")
    return { title: t("findJobs.needsYes"), help: t("finds.provider"), there: true };
  if (problem === "usageLimit") {
    const help = limitWords(t, { resetsAt, next }, now);
    return { title: t("finds.limitTitle"), help, ...thereUnless(next) };
  }
  if (problem === "noProfile") {
    const help = [t("finds.noProfile"), thenWords(t, next)].join(" ");
    return { title: t("findJobs.state.noProfileTitle"), help, profile: true };
  }
  if (problem === "noList")
    return { title: t("finds.noList"), help: t("finds.noListHelp"), there: true };
  const ofSearch = searchWords(t, look);
  if (ofSearch !== undefined || look.now !== "cut") return ofSearch;
  if (problem !== null) return aiWords(t, problem, next);
  const help = [t("finds.kept"), goWords(t, next)].join(" ");
  return { title: t("findJobs.state.stoppedTitle"), help, ...thereUnless(next) };
}

/** Why the reading of the last list ended before its end, for no press of the person's here. */
function earlyWords(t: TFunction, look: PhoneLook): Ended | undefined {
  const { goesOn } = look;
  const next = nextOf(look);
  if (goesOn === "signIn") {
    const help = [t("finds.signIn"), thenWords(t, next)].join(" ");
    return { title: t("findJobs.state.signInTitle"), help, there: true };
  }
  if (goesOn !== "taken" && goesOn !== "away") return undefined;
  const help = [t("finds.away"), goWords(t, next)].join(" ");
  return { title: t("finds.taken"), help, ...thereUnless(next) };
}

/** What stands after the jobs where the list may go on, which only the computer can read. */
export function endWords(t: TFunction, { goesOn }: Pick<PhoneLook, "goesOn">): string | undefined {
  if (goesOn === "byHand" || goesOn === "empty") return t("finds.byHand");
  return goesOn === "more" ? t("finds.more") : undefined;
}

/** What the person has to know of how the last work ended, or nothing where the list says it all. */
export function endedWords(t: TFunction, look: PhoneLook, now: Now): Ended | undefined {
  if (isAtWork(look)) return undefined;
  // With no page left to look at again, what the last press on that came to is over.
  if (look.refused === undefined || !look.again)
    return problemWords(t, look, now) ?? earlyWords(t, look);
  // The page with no yes says so itself, with what the person does about it.
  const saysItself = look.missed.some(({ why }) => why === "needsYes");
  return look.refused === "needsYes" && saysItself ? undefined : refusedWords(t, look.refused);
}

/** Why the search on show did not come anew, and whether it helps to ask for it again. */
export function notAnewWords(
  t: TFunction,
  trouble: LookShown["trouble"],
): { readonly text: string; readonly again: boolean } | undefined {
  if (trouble === "failed") return { text: t("finds.notGiven"), again: true };
  if (trouble !== "updateComputer") return undefined;
  return { text: [t("settings.updateComputer"), t("finds.tooOld")].join(". "), again: false };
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

/** How many of the new jobs are in Left out for another reason than a no, or nothing where none is. */
export function newsOutWords(t: TFunction, look: PhoneLook): string | undefined {
  if (newsWords(t, look) === undefined) return undefined;
  const out = look.jobs.filter(({ fresh, no, group }) => fresh && !no && group === "out").length;
  return out === 0 ? undefined : t("findAgain.newLeftOut", { count: out, n: String(out) });
}

/** When a web search began, as it can take minutes. */
export function startedWords(t: TFunction, look: PhoneLook, language: Language) {
  if (look.now !== "searching" || look.opening === true || look.lookedAt === null) return undefined;
  const style = { hour: "numeric", minute: "2-digit" } as const;
  const time = new Intl.DateTimeFormat(LOCALE[language], style).format(Date.parse(look.lookedAt));
  return t("finds.startedAt", { time });
}

/** Why a page was not read, with what the person does about it. */
export function missedWords(t: TFunction, why: PhoneLook["missed"][number]["why"]): string {
  const words: Readonly<Record<typeof why, string>> = {
    signIn: t("finds.trouble.signIn"),
    needsYes: t("finds.trouble.needsYes"),
    keptOff: t("finds.trouble.keptOff"),
    notOpened: t("finds.trouble.notOpened"),
    noTab: t("finds.trouble.noTab"),
    unreadable: t("finds.trouble.unreadable"),
    private: t("finds.trouble.private"),
    noList: t("finds.trouble.noList"),
  };
  return words[why];
}
