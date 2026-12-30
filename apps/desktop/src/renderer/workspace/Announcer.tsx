// Tells a screen reader what happens in the open application, as T3 Code tells of the open thread:
// a turn that starts, needs the person or ends, and by the person's choice each message and step.
import type { HarnessAsk } from "@applycalm/harness-bridge/asks";
import type { TFunction } from "i18next";
import { type RefObject, use, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { ChoicesContext } from "../choices.ts";
import type { Locale } from "../format.ts";
import { useLanguage, useLocale } from "../i18n.ts";
import { type FeedItem, type RunRow, type Waiting, wordsIn } from "../preview/model.ts";
import { clearedWords } from "./Cleared.tsx";
import { approvalTitle } from "./approval-words.ts";
import { applicationName, foundNone } from "./looked-words.ts";
import type { Looks } from "./live-looks.ts";
import { rowWords } from "./call-words.ts";
import { useFeedFocus } from "./feed-focus.ts";
import { helperEnd, taskOf } from "./helper-words.ts";
import { type Heard, newsOf } from "./feed-news.ts";
import { planWords } from "./plan-words.ts";
import { problemWords } from "./problem-words.ts";
import { joined, shortened, type Voice, voiceOn } from "./voice.ts";

/** A card that waits: its heading, and the application of one that suggests one or writes to it. */
function askWords(t: TFunction, ask: HarnessAsk, locale: Locale): string {
  const title = approvalTitle(t, ask, locale);
  const names = ask.kind === "application" || ask.kind === "message";
  return names ? joined([title, applicationName(t, ask)]) : title;
}

/** A look at the person's other applications, and whether each step in the page asks from now on. */
function lookWords(t: TFunction, looks: Looks): string {
  const said = foundNone(looks) ? t("feed.lookedNone") : t("feed.looked");
  return joined(looks.asksSteps ? [said, t("feed.lookedAsks")] : [said]);
}

/**
 * What each new entry says. One the person made, or that asks nothing of them, says nothing, and
 * SentForm.tsx says the lines of a form they sent.
 */
function useEntryWords() {
  const { t } = useTranslation();
  const language = useLanguage();
  const locale = useLocale();
  const { followUpAfterDays } = use(ChoicesContext);
  const brief = (text: string): string => {
    const start = shortened(text);
    return start === undefined ? text : t("announce.long", { text: start });
  };
  const calls = (item: FeedItem): string | undefined => {
    if (item.kind === "site" && item.closed) return undefined;
    if (item.kind === "site") return item.portal ? t("waiting.portal") : t("waiting.site");
    if (item.kind === "fit") return t("waiting.fit");
    if (item.kind === "cv") return t("waiting.cvChanges");
    if (item.kind === "ready") return t("status.ready");
    if (item.kind === "question") return t("announce.question", { question: brief(item.question) });
    if (item.kind === "approval") return item.waiting && askWords(t, item.waiting.ask, locale);
    if (item.kind === "signIn") return `${t("feed.signInSite")} ${item.site}`;
    if (item.kind === "held") return t("feed.held", { site: item.site });
    if (item.kind === "cleared") return clearedWords(t, item);
    if (item.kind === "missingFile") return `${t("feed.missingFile")} ${item.file}`;
    if (item.kind === "lookedAt") return lookWords(t, item);
    if (item.kind === "toolProblem")
      return joined([t("feed.problem"), problemWords(t, item.problem), t("feed.problemCalm")]);
    if (item.kind === "followUpPlan" || item.kind === "followTip")
      return planWords(t, item, locale, followUpAfterDays);
    if (item.kind === "provider") return t("import.providerTitle");
    if (item.kind === "pack") return t("pack.heading");
    if (item.kind === "emailDraft") return t("emailDraft.heading");
    if (item.kind === "helper" && item.state === "asking")
      return t("announce.helperAsking", { task: brief(taskOf(t, item)) });
    // The feed says why. A second copy of its words here would be read twice.
    if (item.kind === "ended" && item.reason === "byPerson") return t("announce.stopped");
    return item.kind === "ended" || item.kind === "closed" ? t("announce.why") : undefined;
  };
  const tells = (item: FeedItem): string | undefined => {
    if (item.kind === "agent") return brief(wordsIn(item.text, language));
    if (item.kind !== "download") return undefined;
    return `${item.kept ? t("feed.downloaded") : t("feed.notDownloaded")} ${item.file}`;
  };
  // A helper's end is told once: always of one the person asked, else where they hear each step.
  const ends = (item: FeedItem, everything: boolean): string | undefined =>
    item.kind === "helper" && (everything || item.forPerson)
      ? helperEnd(t, item, brief)
      : undefined;
  return { calls, tells, ends };
}

/** A row of the run as it stands in the feed, with the reason of a call that did not go apart. */
function rowText(t: TFunction, row: RunRow): string {
  const { label, detail } = rowWords(t, row);
  if (detail === undefined) return label;
  return "did" in row && row.came !== "done" ? joined([label, detail]) : `${label} ${detail}`;
}

/** How a run ended: done, or with the tab handed to the person, as at a CAPTCHA. */
function endWords(t: TFunction, waiting: Waiting | undefined): string {
  if (waiting === "page") return t("waiting.page");
  return waiting === "form" ? t("waiting.form") : t("announce.done");
}

interface AnnouncerProps {
  readonly feed: readonly FeedItem[];
  /** What the application waits on the person for. */
  readonly waiting: Waiting | undefined;
  readonly scroller: RefObject<HTMLElement | null>;
}

export function Announcer({ feed, waiting, scroller }: AnnouncerProps) {
  const { t } = useTranslation();
  const { announcements } = use(ChoicesContext);
  const region = useRef<HTMLDivElement>(null);
  const voice = useRef<Voice>(undefined);
  const heard = useRef<Heard>(undefined);
  const { calls, tells, ends } = useEntryWords();
  useFeedFocus(scroller);
  useEffect(() => {
    const speaker = voiceOn((text) => {
      if (region.current !== null) region.current.textContent = text;
    });
    voice.current = speaker;
    return speaker.stop;
  }, []);
  useEffect(() => {
    const read = newsOf(heard.current, feed);
    heard.current = read.heard;
    const { news } = read;
    if (news === undefined) return;
    const everything = announcements === "everything";
    const said = news.entries.flatMap(
      (item) => calls(item) ?? (announcements === "status" ? undefined : tells(item)) ?? [],
    );
    const helpers = news.entries.flatMap((item) => ends(item, everything) ?? []);
    const last = everything ? news.lastStep : undefined;
    const texts = [
      ...(last === undefined ? [] : [rowText(t, last)]),
      ...(news.started ? [t("announce.working")] : []),
      ...(news.stops ? [t("composer.stopping")] : []),
      ...said,
      ...(news.done ? [endWords(t, waiting)] : []),
    ];
    if (texts.length > 0) voice.current?.say(joined(texts));
    if (helpers.length > 0) voice.current?.also(joined(helpers));
    if (everything && news.step !== undefined) voice.current?.step(rowText(t, news.step));
  });
  // No role="status": T3 Code found that Orca drops the updates of one.
  // It speaks on while the side chat hides the feed it stands in (SideRoom.tsx).
  return <div ref={region} data-part="announcer" aria-live="polite" className="visible sr-only" />;
}
