import { ChevronDown, CircleSlash, FileDown, FileX } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLanguage } from "../i18n.ts";
import type { Application, FeedItem } from "../preview/model.ts";
import { ContentText, FOCUS, Icon } from "@applycalm/ui";
import { AgentChanged } from "./AgentChanged.tsx";
import { FitCard, QuestionCard, ReadyCard, SiteCard } from "./Cards.tsx";
import { CvChanges } from "./CvChanges.tsx";
import { FindBar, useFindKeys } from "./FindBar.tsx";
import { FeedPictures } from "./FeedPictures.tsx";
import { EmailDraftCard, PackCard } from "./PackCards.tsx";
import { Rail } from "./Rail.tsx";
import { Run } from "./Run.tsx";
import { HeldForm, ProviderCard, RunEnded } from "./RunNotes.tsx";
import { When } from "./When.tsx";
import { COMPOSER_FIELD } from "./composer-send.ts";
import { followNewest, type Followed } from "./feed-follow.ts";
import { marksOf, type RailMark } from "./rail.ts";

function AgentText({ item }: { readonly item: Extract<FeedItem, { kind: "agent" }> }) {
  const language = useLanguage();
  return <ContentText className="text-body leading-relaxed">{item.text[language]}</ContentText>;
}

/** What the person wrote, at the end side, as in T3 Code. */
function PersonText({ item }: { readonly item: Extract<FeedItem, { kind: "person" }> }) {
  const { t } = useTranslation();
  return (
    <div className="flex justify-end ps-12">
      <div className="flex min-w-0 flex-col items-end gap-2">
        <FeedPictures pictures={item.pictures ?? []} />
        <div data-from="person" className="rounded-card bg-sunken px-3 py-2">
          <span className="sr-only">{t("feed.yourMessage")}</span>
          <ContentText className="text-body">{item.text}</ContentText>
        </div>
      </div>
    </div>
  );
}

/** ApplyCalm found the posting closed, and stopped the agent (ARCHITECTURE §6.3). */
function Closed({ item }: { readonly item: Extract<FeedItem, { kind: "closed" }> }) {
  const { t } = useTranslation();
  return (
    <p className="flex items-baseline gap-2 text-small">
      <When at={item.at} />
      <Icon icon={CircleSlash} className="mt-0.5 self-start text-ink-muted" />
      <span>{t("feed.postingClosed")}</span>
    </p>
  );
}

/** A file a page of the tab downloaded, kept in the application's folder or not. */
function Downloaded({ item }: { readonly item: Extract<FeedItem, { kind: "download" }> }) {
  const { t } = useTranslation();
  return (
    <p className="flex items-baseline gap-2 text-small">
      <When at={item.at} />
      <Icon icon={item.kept ? FileDown : FileX} className="mt-0.5 self-start text-ink-muted" />
      {/* The name goes to its own line before it is cut, as it is what the person looks for. */}
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
        <span>{item.kept ? t("feed.downloaded") : t("feed.notDownloaded")}</span>
        <bdi className="min-w-0 break-words text-ink-muted">{item.file}</bdi>
      </span>
    </p>
  );
}

function Item({ item }: { readonly item: FeedItem }) {
  if (item.kind === "tookOver") return <AgentChanged item={item} />;
  if (item.kind === "run") return <Run item={item} />;
  if (item.kind === "agent") return <AgentText item={item} />;
  if (item.kind === "person") return <PersonText item={item} />;
  if (item.kind === "site") return <SiteCard item={item} />;
  if (item.kind === "fit") return <FitCard item={item} />;
  if (item.kind === "cv") return <CvChanges item={item} />;
  if (item.kind === "question") return <QuestionCard item={item} />;
  if (item.kind === "closed") return <Closed item={item} />;
  if (item.kind === "download") return <Downloaded item={item} />;
  if (item.kind === "ended") return <RunEnded item={item} />;
  if (item.kind === "provider") return <ProviderCard item={item} />;
  if (item.kind === "held") return <HeldForm item={item} />;
  if (item.kind === "pack") return <PackCard item={item} />;
  if (item.kind === "emailDraft") return <EmailDraftCard item={item} />;
  return <ReadyCard item={item} />;
}

/** One entry of the feed. Find looks through each but a run, whose steps T3 Code leaves out too. */
function Entry({ item }: { readonly item: FeedItem }) {
  return (
    // A change of agent stands in the feed's middle, 16 px in from each side.
    <li
      data-find-text={item.kind === "run" ? undefined : ""}
      className={item.kind === "tookOver" ? "w-[calc(100%_-_--spacing(8))] self-center" : undefined}
    >
      <Item item={item} />
    </li>
  );
}

/**
 * T3 Code's "Scroll to end", over the foot of a feed the person has read back from its end. A
 * press with the pointer leaves the focus where it was, as T3 Code's does.
 */
function ToEnd({ onPress }: { readonly onPress: (byKeys: boolean) => void }) {
  const { t } = useTranslation();
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center">
      <button
        type="button"
        onPointerDown={(event) => event.preventDefault()}
        onClick={(event) => onPress(event.currentTarget === document.activeElement)}
        className={`pointer-events-auto inline-flex h-7 items-center gap-1 rounded-full border border-line-strong bg-raised ps-2 pe-3 text-small hover:bg-sunken ${FOCUS}`}
      >
        <Icon icon={ChevronDown} />
        {t("feed.toEnd")}
      </button>
    </div>
  );
}

/** The activity feed, newest at the bottom. It opens on its newest entry and follows it. */
export function Feed({ application }: { readonly application: Application }) {
  const { t } = useTranslation();
  const scroller = useRef<HTMLElement>(null);
  const followed = useRef<Followed>(undefined);
  const [atEnd, setAtEnd] = useState(true);
  const [finding, setFinding] = useState(false);
  useEffect(() => {
    const feed = scroller.current;
    if (feed === null) return undefined;
    const now = followNewest(feed, setAtEnd);
    followed.current = now;
    return now.stop;
  }, []);
  // A press with the keyboard removes the button that had the focus, so the message box takes it.
  const toEnd = (byKeys: boolean) => {
    followed.current?.toEnd();
    if (byKeys) document.getElementById(COMPOSER_FIELD)?.focus({ preventScroll: true });
  };
  const marks = useMemo(() => marksOf(application.feed), [application.feed]);
  const goTo = ({ index }: RailMark) => {
    const entry = scroller.current?.firstElementChild?.children[index];
    if (entry !== undefined) followed.current?.goTo(entry);
  };
  const closeFind = () => {
    setFinding(false);
    followed.current?.hold(false);
    document.getElementById(COMPOSER_FIELD)?.focus({ preventScroll: true });
  };
  useFindKeys(scroller, {
    open: finding,
    onAsk: () => {
      followed.current?.hold(true);
      setFinding(true);
    },
    onClose: closeFind,
  });
  // Chromium's scroll anchoring followed text a late font moved inside its lines, and pulled the
  // feed 1 to 1.5 px back from its end in some runs. While it follows, the feed keeps its own place.
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <section
        ref={scroller}
        data-part="feed"
        aria-label={t("workspace.activity")}
        // The padding keeps a control the keyboard reaches clear of Scroll to end.
        className={`min-h-0 flex-1 scroll-pb-10 overflow-y-auto [overflow-anchor:none] ${finding ? "scroll-pt-16" : ""}`}
      >
        {/* The find bar lies over the feed's top, so the first entry starts under it. The room is
            a part of its own: a change of the list's padding would move what the person reads. */}
        <ol className={`flex flex-col gap-4 px-4 py-4 ${finding ? "before:h-8" : ""}`}>
          {application.feed.map((item, index) => (
            <Entry key={`${item.kind}-${index}`} item={item} />
          ))}
        </ol>
      </section>
      <Rail feed={scroller} marks={marks} onGo={goTo} />
      {/* Find has the feed's place while its bar is open, so Scroll to end waits, as T3 Code's. */}
      {atEnd || finding ? null : <ToEnd onPress={toEnd} />}
      {finding ? <FindBar feed={scroller} onClose={closeFind} /> : null}
    </div>
  );
}
