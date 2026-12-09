import { Collapsible } from "@base-ui/react/collapsible";
import {
  ArrowRight,
  ArrowRightLeft,
  ChevronDown,
  ChevronRight,
  CircleSlash,
  FileDown,
  FileX,
  LoaderCircle,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { duration } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import type { Application, FeedItem, StepRow } from "../preview/model.ts";
import { ContentText, FOCUS, Icon } from "@applycalm/ui";
import { AgentName } from "./AgentName.tsx";
import { FitCard, QuestionCard, ReadyCard, SiteCard } from "./Cards.tsx";
import { CvChanges } from "./CvChanges.tsx";
import { FindBar, useFindKeys } from "./FindBar.tsx";
import { EmailDraftCard, PackCard } from "./PackCards.tsx";
import { HeldForm, ProviderCard, RunEnded } from "./RunNotes.tsx";
import { When } from "./When.tsx";
import { COMPOSER_FIELD } from "./composer-send.ts";
import { stepWords } from "./words.ts";

function Step({ row, live }: { readonly row: StepRow; readonly live: boolean }) {
  const { t } = useTranslation();
  return (
    <li className="flex min-h-6 items-baseline gap-2 text-small">
      <When at={row.at} />
      <span className="w-4 shrink-0 self-center">
        {live ? (
          <Icon
            icon={LoaderCircle}
            className="animate-spin text-accent motion-reduce:animate-none"
          />
        ) : null}
      </span>
      <span className="shrink-0">{stepWords(t, row.step)}</span>
      {row.detail === undefined ? null : (
        <bdi className="min-w-0 truncate text-ink-muted">{row.detail}</bdi>
      )}
    </li>
  );
}

/** One run of the agent. A finished run folds into one line, as in T3 Code. */
function Run({ item }: { readonly item: Extract<FeedItem, { kind: "run" }> }) {
  const { t } = useTranslation();
  const language = useLanguage();
  const live = item.live === true;
  const time = duration(item.seconds, language);
  const last = item.steps.length - 1;
  return (
    <Collapsible.Root defaultOpen={live}>
      <Collapsible.Trigger
        className={`group flex h-7 items-center gap-2 rounded-control text-small text-ink-muted hover:text-ink ${FOCUS}`}
      >
        <When at={item.at} />
        <Icon
          icon={ChevronRight}
          pointing
          className="group-data-panel-open:rotate-90 rtl:group-data-panel-open:-rotate-90"
        />
        {live ? t("feed.working", { duration: time }) : t("feed.worked", { duration: time })}
      </Collapsible.Trigger>
      <Collapsible.Panel>
        <ol className="flex flex-col gap-1 pt-1">
          {item.steps.map((row, index) => (
            <Step key={`${row.step}-${index}`} row={row} live={live && index === last} />
          ))}
        </ol>
      </Collapsible.Panel>
    </Collapsible.Root>
  );
}

function AgentText({ item }: { readonly item: Extract<FeedItem, { kind: "agent" }> }) {
  const language = useLanguage();
  return <ContentText className="text-body leading-relaxed">{item.text[language]}</ContentText>;
}

/** What the person wrote, at the end side, as in T3 Code. */
function PersonText({ item }: { readonly item: Extract<FeedItem, { kind: "person" }> }) {
  const { t } = useTranslation();
  return (
    <div className="flex justify-end ps-12">
      <div data-from="person" className="rounded-card bg-sunken px-3 py-2">
        <span className="sr-only">{t("feed.yourMessage")}</span>
        <ContentText className="text-body">{item.text}</ContentText>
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

/** Another agent runs the application from this turn on, as T3 Code's handoff line shows it. */
function AgentChanged({ item }: { readonly item: Extract<FeedItem, { kind: "tookOver" }> }) {
  const { t } = useTranslation();
  return (
    <p data-part="agent-changed" className="flex items-baseline gap-2 text-small">
      <When at={item.at} />
      <Icon icon={ArrowRightLeft} pointing className="mt-0.5 self-start text-ink-muted" />
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span>{t("feed.agentChanged")}</span>
        <span className="flex min-w-0 text-ink-muted">
          <AgentName agent={item.from} />
        </span>
        {/* The arrow keeps to the agent after it, so a line that wraps starts with it. */}
        <span className="flex min-w-0 items-center gap-2">
          <Icon icon={ArrowRight} pointing className="shrink-0 text-ink-muted" />
          <AgentName agent={item.to} />
        </span>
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

// Within this distance of the end the feed follows its newest entry, as T3 Code's timeline does.
const FOLLOW_PX = 40;

interface Followed {
  /** Goes to the newest entry and follows it again, as the person asks with Scroll to end. */
  readonly toEnd: () => void;
  /** While held the feed stays where it is as it grows, as T3 Code's timeline does under find. */
  readonly hold: (on: boolean) => void;
  readonly stop: () => void;
}

/**
 * Keeps the feed on its newest entry as it grows, until the person scrolls back from it, and
 * tells `onFollow` each time that changes.
 */
function followNewest(feed: HTMLElement, onFollow: (following: boolean) => void): Followed {
  let following = true;
  let placed: number | undefined;
  let held = false;
  // A person who reads back keeps their place when an entry above them changes, and so does a
  // feed that find holds, by Chromium's anchoring.
  const anchor = () => {
    feed.style.overflowAnchor = held || !following ? "auto" : "";
  };
  const follow = (now: boolean) => {
    if (now !== following) onFollow(now);
    following = now;
    anchor();
  };
  // The true end can fall between two pixels. scrollHeight rounds it, and a feed placed past it
  // was pulled back a pixel in some runs, so the feed takes the whole pixel at or before it.
  const toEnd = () => {
    const list = feed.firstElementChild;
    if (!following || list === null) return;
    const end = list.getBoundingClientRect().height - feed.getBoundingClientRect().height;
    feed.scrollTop = Math.max(0, Math.floor(end));
    placed = feed.scrollTop;
  };
  // The scroll event of toEnd can arrive after the feed grew again. The feed is still where
  // toEnd put it, so the person did not scroll back. A person who comes back there follows again.
  const read = () => {
    if (!held && following && feed.scrollTop === placed) return;
    follow(feed.scrollHeight - feed.scrollTop - feed.clientHeight <= FOLLOW_PX);
  };
  // A taller window or a folded run can bring the end into view with no scroll, so a feed that
  // does not follow reads its place again.
  const sizes = new ResizeObserver(() => (following && !held ? toEnd() : read()));
  sizes.observe(feed);
  for (const child of feed.children) sizes.observe(child);
  feed.addEventListener("scroll", read);
  return {
    toEnd: () => {
      follow(true);
      toEnd();
    },
    hold: (on) => {
      held = on;
      anchor();
      if (on) return;
      // A feed let go at its end goes to its newest entry, which came while it was held.
      if (following) toEnd();
      else read();
    },
    stop: () => {
      sizes.disconnect();
      feed.removeEventListener("scroll", read);
    },
  };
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
            // Find looks through every entry but a run, whose steps T3 Code leaves out too.
            <li key={`${item.kind}-${index}`} data-find-text={item.kind === "run" ? undefined : ""}>
              <Item item={item} />
            </li>
          ))}
        </ol>
      </section>
      {/* Find has the feed's place while its bar is open, so Scroll to end waits, as T3 Code's. */}
      {atEnd || finding ? null : <ToEnd onPress={toEnd} />}
      {finding ? <FindBar feed={scroller} onClose={closeFind} /> : null}
    </div>
  );
}
