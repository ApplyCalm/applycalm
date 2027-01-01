// The words for an application of another computer: what it waits for, where it stands in the line
// there and why its agent stopped. They name that computer where the person has to go on at it. A
// connected computer is told no agent's name, so none is named here either.
import type { PagePicture, PhoneJob } from "@applycalm/core/phone-link/job";
import type { NeedLine } from "@applycalm/core/phone-link/need-lines";
import type { Listed } from "@applycalm/core/phone-side/application-list";
import type { LineRow } from "@applycalm/core/phone-side/line-rows";
import type { Told } from "@applycalm/core/phone-side/open-job";
import type { Need } from "@applycalm/core/phone-side/needs";
import { type HasPage, inPage, onComputerOnly, waitsNow } from "@applycalm/core/phone-side/waits";
import type { TFunction } from "i18next";
import { CircleSlash } from "lucide-react";
import type { OtherComputer } from "../../shared/other-computer.ts";
import { count, isolated, type Locale } from "../format.ts";
import { whenWords } from "../when-words.ts";
import { statusMark, statusWord } from "../workspace/words.ts";

const ownName = (view: OtherComputer | undefined): string | undefined =>
  view?.state === "paired" ? view.name : undefined;

/** What the other computer is called as the name of its page: what it calls itself, if it said so. */
export const computerTitle = (t: TFunction, view: OtherComputer | undefined): string =>
  ownName(view) ?? t("other.title");

/** The same inside a sentence. */
export function nameIn(t: TFunction, view: OtherComputer): string {
  const name = ownName(view);
  return name === undefined ? t("other.unnamed") : isolated(name);
}

export function needWord(t: TFunction, line: NeedLine): string {
  const words: Record<NeedLine, string> = {
    question: t("waiting.question"),
    site: t("waiting.site"),
    otherSite: t("waiting.frameSite"),
    fit: t("waiting.fit"),
    cvChanges: t("waiting.cvChanges"),
    helper: t("waiting.helper"),
    form: t("waiting.form"),
    refill: t("waiting.refill"),
    siteAgain: t("waiting.site"),
    approval: t("waiting.approval"),
    ready: t("status.ready"),
    emailMade: t("other.needs.emailMade"),
    packMade: t("other.needs.packMade"),
    agent: t("waiting.tryAgain"),
    failed: t("waiting.stopped"),
    next: t("run.endedWhy.notStarted"),
    onComputer: t("other.needs.there"),
  };
  return words[line];
}

/** The mark of what waits for the person, as the app's own lists have it. */
export const needMark = ({ kind }: Pick<Need, "kind">) =>
  statusMark(kind === "ready" ? "ready" : "needsYou");

/** Where an application stands, in words and by its mark. One whose posting closed says that. */
export const standing = (t: TFunction, { status, closed }: Pick<Listed, "status" | "closed">) =>
  closed === true
    ? { says: t("posting.closed"), mark: { icon: CircleSlash, tone: "text-ink-muted" } }
    : { says: statusWord(t, status), mark: statusMark(status) };

/** What an application in the line there waits for. */
export function lineWord(t: TFunction, { says }: Pick<LineRow, "says">, locale: Locale): string {
  if (says.kind === "startsAfter") return t("line.startsAfter", { name: isolated(says.name) });
  if (says.kind === "waitsForSite")
    return says.name === undefined
      ? t("line.waitsForSiteOther")
      : t("line.waitsForSite", { name: isolated(says.name) });
  if (says.kind === "place")
    return t("line.placeOf", {
      place: count(says.place, locale),
      total: count(says.total, locale),
    });
  const words = {
    notStarted: t("line.notStarted"),
    waitsForRoom: t("line.waitsForRoom"),
    waitsForLimit: t("line.waitsForLimit"),
    waitsForSignIn: t("other.waitsForSignIn"),
    next: t("line.next"),
    waits: t("line.waits"),
  };
  return words[says.kind];
}

/** The button that starts one of the line, at once or first in it. */
export const startWord = (t: TFunction, starts: LineRow["starts"]): string =>
  starts === "front"
    ? t("line.toFront")
    : starts === "next"
      ? t("line.startNext")
      : t("line.start");

/** What became of a press. After Skip its card says so. */
export function toldWord(t: TFunction, told: Exclude<Told, "skipped">, computer: string): string {
  const words: Record<Exclude<Told, "skipped">, string> = {
    changed: t("other.told.changed"),
    cvChanged: t("other.told.cvChanged"),
    cvAtWork: t("other.told.cvAtWork", { computer }),
    notTaken: t("other.told.notTaken", { computer }),
    lost: t("other.told.lost", { computer }),
    notArrived: t("other.told.notArrived", { computer }),
    answered: t("other.told.answered", { computer }),
  };
  return words[told];
}

type Why = readonly (readonly [reasons: readonly string[], words: string])[];

const whys = (t: TFunction, computer: string): Why => [
  [["usageLimit"], t("other.why.usageLimit")],
  [["byPerson"], t("other.why.byPerson", { computer })],
  [["tookControl"], t("run.endedWhy.tookControl")],
  [["otherApplication"], t("run.endedWhy.otherApplication")],
  [["noCv"], t("other.why.noCv", { computer })],
  [["tabCrashed"], t("other.why.tabCrashed", { computer })],
  [["postingClosed"], t("feed.postingClosed")],
  [["noPage", "noResults", "openCodeSearch"], t("run.endedWhy.noPage")],
  [["signedOut", "cliSignedOut"], t("other.why.signedOut", { computer })],
  [["cliLink", "piLink"], t("other.why.needsLink", { computer })],
  [["stopped", "codexError", "cliFailed", "piFailed", "openCodeFailed"], t("other.why.stopped")],
];

/**
 * Why the agent stopped there, or that its next step has not begun where there is no reason. For a
 * reason that only the other computer can mend, or one this app does not know, it says to look there.
 */
export function whyWord(t: TFunction, reason: string | null, computer: string): string {
  if (reason === null) return t("run.endedWhy.notStarted");
  const known = whys(t, computer).find(([reasons]) => reasons.includes(reason));
  return known?.[1] ?? t("other.why.there", { computer });
}

interface Limit {
  /** When it resets, where the agent said it. */
  readonly resetsAt: string | undefined;
  readonly now: Date;
  readonly locale: Locale;
  /** Whether the card has Try again. */
  readonly canRetry: boolean;
  readonly computer: string;
}

/** When the usage limit that the agent reached resets, and what to do until then. */
export function limitWords(t: TFunction, limit: Limit): string {
  const { resetsAt, now, locale, canRetry, computer } = limit;
  if (resetsAt === undefined)
    return canRetry
      ? t("other.limit.unknown", { computer })
      : t("other.limit.unknownThere", { computer });
  const at = new Date(resetsAt);
  if (at <= now) return canRetry ? t("other.limit.over") : t("other.limit.overThere", { computer });
  const { when } = whenWords(t, at, now, locale);
  return canRetry
    ? t("other.limit.at", { when, computer })
    : t("other.limit.atThere", { when, computer });
}

/** Where the person goes on with what has no card here: on the application's page, which opens here
 * too, or at the other computer. Undefined where a card here takes it. */
export function thereWords(
  t: TFunction,
  job: PhoneJob,
  computer: string,
  hasPage: HasPage = false,
): string | undefined {
  const here = inPage(job, hasPage);
  if (here !== undefined)
    return {
      ready: t("other.there.readyHere"),
      pack: t("other.there.pack"),
      form: t("other.there.formHere", { computer }),
      held: t("other.there.heldHere"),
    }[here];
  if (waitsNow(job) === "ready") {
    const made = { email: t("other.there.email"), pack: t("other.there.pack") };
    return job.made === undefined
      ? t("other.there.ready", { computer })
      : [made[job.made], t("other.there.goOn", { computer })].join(" ");
  }
  return onComputerOnly(job, hasPage) ? t("other.there.goOn", { computer }) : undefined;
}

/** What a screen reader says of a page of a CV's file: its words, or where they can be read. */
export function pageWords(
  t: TFunction,
  { text, onFirst }: Pick<PagePicture, "text" | "onFirst">,
  place: { readonly at: string; readonly of: string },
): string {
  if (onFirst !== true) return text === "" ? t("other.pages.silent", place) : text;
  return text === "" ? t("other.pages.onFirst", place) : `${t("other.pages.whole", place)} ${text}`;
}
