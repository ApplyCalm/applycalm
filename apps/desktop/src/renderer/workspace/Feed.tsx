import { ChevronDown, CircleSlash, EyeOff, FileDown, FileX, Globe } from "lucide-react";
import {
  type ComponentProps,
  type RefObject,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { FindRequest } from "../frame/find-request.ts";
import { useTranslation } from "react-i18next";
import type { DownloadWhy } from "@applycalm/core/run-events";
import {
  DOWNLOAD_MEGABYTES,
  DOWNLOADS_A_LAUNCH,
  DOWNLOADS_AT_ONCE,
} from "../../shared/download-limits.ts";
import { count, megabytes } from "../format.ts";
import { useLanguage, useLocale } from "../i18n.ts";
import { type Application, type FeedItem, wordsIn } from "../preview/model.ts";
import { ContentText, FOCUS, Icon } from "@applycalm/ui";
import { Announcer } from "./Announcer.tsx";
import { ApprovalCard } from "./ApprovalCard.tsx";
import { AgentChanged } from "./AgentChanged.tsx";
import { Cleared } from "./Cleared.tsx";
import { QuestionCard } from "./QuestionCard.tsx";
import { HelperNote } from "./Helper.tsx";
import { FitCard, ReadyCard } from "./Cards.tsx";
import { SiteCard } from "./SiteCard.tsx";
import { CvChanges } from "./CvChanges.tsx";
import { FindBar, useFindKeys } from "./FindBar.tsx";
import { CopyMade, Forked } from "./Forked.tsx";
import { EmailDraftCard, PackCard } from "./PackCards.tsx";
import { CopyMessage } from "./CopyMessage.tsx";
import { PersonText } from "./PersonText.tsx";
import { QuoteMessage } from "./QuoteMessage.tsx";
import { Rail } from "./Rail.tsx";
import { Run } from "./Run.tsx";
import { HeldForm, ProviderCard, RunEnded } from "./RunNotes.tsx";
import { AppliedByItself, MaybeSent, SentSaid } from "./SentForm.tsx";
import { LookedAt } from "./LookedAt.tsx";
import { Suggested } from "./Suggested.tsx";
import { AgentPlan } from "./PlanLines.tsx";
import { ToolProblemLine } from "./ToolProblemLine.tsx";
import { When } from "./When.tsx";
import { COMPOSER_FIELD } from "./composer-send.ts";
import { FeedPosition, followNewest, KeepPlace, type Followed, type Keep } from "./feed-follow.ts";
import {
  type Aside,
  asidesOf,
  foldsOf,
  foldStates,
  joinsOf,
  keysOf,
  type Join,
  ownEntries,
  type Press,
} from "./feed-parts.ts";
import { marksOf, type RailMark } from "./rail.ts";
import { SetAside } from "./set-aside.ts";
import { closeSide } from "./side-box.ts";
import { WaitingNow, waitingNow } from "./use-approval-answer.ts";

function AgentText({ item }: { readonly item: Extract<FeedItem, { kind: "agent" }> }) {
  const words = wordsIn(item.text, useLanguage());
  const shown = useRef<HTMLParagraphElement>(null);
  return (
    <div className="group/message relative">
      <ContentText
        ref={shown}
        className={`text-body leading-relaxed ${use(SetAside) ? "text-ink-muted" : ""}`}
      >
        {words}
      </ContentText>
      <CopyMessage text={words} className="absolute start-0 top-full -ms-0.5 -mt-1" />
      <QuoteMessage words={shown} />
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

/** Where the person signs in, by the tab's own address, whatever the page and the agent say. */
function SignIn({ item }: { readonly item: Extract<FeedItem, { kind: "signIn" }> }) {
  const { t } = useTranslation();
  return (
    <p className="flex items-baseline gap-2 text-small">
      <When at={item.at} />
      <Icon icon={Globe} className="mt-0.5 self-start text-ink-muted" />
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
        <span>{t("feed.signInSite")}</span>
        <bdi className="min-w-0 font-medium break-all">{item.site}</bdi>
        <span className="basis-full text-ink-muted">{t("feed.signInNext")}</span>
      </span>
    </p>
  );
}

/** The run holds events a newer version saved that this one can't show, kept as saved (Next 339). */
function Hidden({ item }: { readonly item: Extract<FeedItem, { kind: "hidden" }> }) {
  const { t } = useTranslation();
  return (
    <p className="flex items-baseline gap-2 text-small">
      <When at={item.at} />
      <Icon icon={EyeOff} className="mt-0.5 self-start text-ink-muted" />
      <span>{t("feed.hiddenEvents")}</span>
    </p>
  );
}

/** A file a page of the tab downloaded, kept in the application's folder or not, and why not. */
function Downloaded({ item }: { readonly item: Extract<FeedItem, { kind: "download" }> }) {
  const { t } = useTranslation();
  const locale = useLocale();
  // The words for a download a limit stopped, by the limit (ARCHITECTURE §4.5).
  const stopped: Record<DownloadWhy, string> = {
    tooLarge: t("feed.downloadTooLarge", { size: megabytes(DOWNLOAD_MEGABYTES, locale) }),
    displaced: t("feed.downloadDisplaced", { atOnce: count(DOWNLOADS_AT_ONCE, locale) }),
    full: t("feed.downloadsFull"),
    disk: t("feed.downloadDiskFull"),
    tooMany: t("feed.downloadsTooMany", { most: count(DOWNLOADS_A_LAUNCH, locale) }),
  };
  const notKept = item.why === undefined ? t("feed.notDownloaded") : stopped[item.why];
  return (
    <p className="flex items-baseline gap-2 text-small">
      <When at={item.at} />
      <Icon icon={item.kept ? FileDown : FileX} className="mt-0.5 self-start text-ink-muted" />
      {/* The name goes to its own line before it is cut, as it is what the person looks for. */}
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
        <span>{item.kept ? t("feed.downloaded") : notKept}</span>
        <bdi className="min-w-0 break-words text-ink-muted">{item.file}</bdi>
      </span>
    </p>
  );
}

/** An attachment the agent worked without, and how the person gives it again (Next 254). */
function MissingFile({ item }: { readonly item: Extract<FeedItem, { kind: "missingFile" }> }) {
  const { t } = useTranslation();
  return (
    <p className="flex items-baseline gap-2 text-small">
      <When at={item.at} />
      <Icon icon={FileX} className="mt-0.5 self-start text-attention" />
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
        <span>{t("feed.missingFile")}</span>
        <bdi className="min-w-0 break-words text-ink-muted">{item.file}</bdi>
      </span>
    </p>
  );
}

interface EntryProps {
  readonly item: FeedItem;
  /** How a run stands in the feed, whether it is open, and what a press on it does. */
  readonly run: Omit<ComponentProps<typeof Run>, "item"> | undefined;
  /** The person's messages around one of theirs, which it joins. */
  readonly join: Join | undefined;
}

function Item({ item, run, join }: EntryProps) {
  if (item.kind === "tookOver") return <AgentChanged item={item} />;
  if (item.kind === "helper") return <HelperNote item={item} />;
  if (item.kind === "run") return run === undefined ? null : <Run item={item} {...run} />;
  if (item.kind === "agent") return <AgentText item={item} />;
  if (item.kind === "person") return <PersonText item={item} join={join} />;
  if (item.kind === "site") return <SiteCard item={item} />;
  if (item.kind === "fit") return <FitCard item={item} />;
  if (item.kind === "cv") return <CvChanges item={item} />;
  if (item.kind === "question") return <QuestionCard item={item} />;
  if (item.kind === "approval") return <ApprovalCard item={item} />;
  if (item.kind === "closed") return <Closed item={item} />;
  if (item.kind === "signIn") return <SignIn item={item} />;
  if (item.kind === "lookedAt") return <LookedAt item={item} />;
  if (item.kind === "toolProblem") return <ToolProblemLine item={item} />;
  if (item.kind === "followUpPlan" || item.kind === "followTip") return <AgentPlan item={item} />;
  if (item.kind === "suggested") return <Suggested item={item} />;
  if (item.kind === "hidden") return <Hidden item={item} />;
  if (item.kind === "cleared") return <Cleared item={item} />;
  if (item.kind === "forked") return <Forked item={item} />;
  if (item.kind === "copyMade") return <CopyMade item={item} />;
  if (item.kind === "download") return <Downloaded item={item} />;
  if (item.kind === "missingFile") return <MissingFile item={item} />;
  if (item.kind === "ended") return <RunEnded item={item} />;
  if (item.kind === "provider") return <ProviderCard item={item} />;
  if (item.kind === "held") return <HeldForm item={item} />;
  if (item.kind === "applied") return <AppliedByItself item={item} />;
  if (item.kind === "maybeSent") return <MaybeSent item={item} />;
  if (item.kind === "pack") return <PackCard item={item} />;
  if (item.kind === "emailDraft") return <EmailDraftCard item={item} />;
  return <ReadyCard item={item} />;
}

// One line runs along the entries set aside one after another, over the gaps between them.
const ASIDE =
  "relative ps-3 before:absolute before:inset-y-0 before:start-0 before:w-px before:bg-line-strong";
const ASIDE_ON = `${ASIDE} before:-bottom-4`;

interface EntryAt extends EntryProps {
  readonly hidden: boolean;
  /** How it stands among the entries set aside around it, if it is. */
  readonly aside: Aside | undefined;
}

/** One entry of the feed. Find looks through each but a run, whose steps T3 Code leaves out too. */
function Entry({ item, run, join, hidden, aside }: EntryAt) {
  const { t } = useTranslation();
  // The rail finds an entry by its place, so a hidden one leaves an empty item.
  if (hidden) return <li hidden />;
  return (
    <li
      data-find-text={item.kind === "run" ? undefined : ""}
      data-aside={aside && (aside.on ? "on" : "last")}
      className={aside && (aside.on ? ASIDE_ON : ASIDE)}
    >
      {aside?.first ? <p className="pb-1 text-small text-ink-muted">{t("feed.setAside")}</p> : null}
      <SetAside value={aside !== undefined}>
        <Item item={item} run={run} join={join} />
      </SetAside>
    </li>
  );
}

interface EntriesProps {
  readonly feed: readonly FeedItem[];
  /** The find bar is open over the feed's top. */
  readonly finding: boolean;
}

/** The feed's entries, each with how it stands by its neighbours. */
function Entries({ feed, finding }: EntriesProps) {
  const folds = useMemo(() => foldsOf(feed), [feed]);
  const joins = useMemo(() => joinsOf(feed), [feed]);
  const keys = useMemo(() => keysOf(feed), [feed]);
  // The person's last press on each run's fold.
  const [presses, setPresses] = useState<ReadonlyMap<string, Press>>(new Map());
  const { open, hidden } = useMemo(() => foldStates(feed, folds, presses), [feed, folds, presses]);
  const asides = useMemo(() => asidesOf(feed, hidden), [feed, hidden]);
  const runAt = (index: number, key: string): EntryProps["run"] => {
    const fold = folds.get(index);
    if (fold === undefined) return undefined;
    const onPress = (now: boolean) =>
      setPresses((before) => new Map(before).set(key, { live: fold.live, open: now }));
    return { fold, open: open.has(index), onPress };
  };
  return (
    // The find bar lies over the feed's top, so the first entry starts under it. The room is a
    // part of its own: a change of the list's padding would move what the person reads.
    <ol
      className={`flex flex-col gap-4 px-4 py-4 [overflow-anchor:none] ${finding ? "before:h-8" : ""}`}
    >
      {keys.map((key, index) => {
        const item = feed[index];
        return item === undefined ? null : (
          <Entry
            key={key}
            item={item}
            run={runAt(index, key)}
            join={joins.get(index)}
            hidden={hidden.has(index)}
            aside={asides.get(index)}
          />
        );
      })}
    </ol>
  );
}

/**
 * T3 Code's "Scroll to end", over the foot of a feed the person has read back from its end. A
 * press with the pointer leaves the focus where it was, as T3 Code's does.
 */
function ToEnd({
  scroller,
  onPress,
}: {
  readonly scroller: RefObject<HTMLElement | null>;
  readonly onPress: (byKeys: boolean) => void;
}) {
  const { t } = useTranslation();
  const button = useRef<HTMLButtonElement>(null);
  // A run opened near the foot can put this new button under the pointer. Leave the
  // heading clear for a second press until the person scrolls or leaves the heading.
  useLayoutEffect(() => {
    const feed = scroller.current;
    const heading = feed?.querySelector("[data-part=run] > button[aria-expanded=true]:focus");
    const pill = button.current;
    if (!feed || !heading || !pill) return undefined;
    const row = heading.getBoundingClientRect();
    const box = pill.getBoundingClientRect();
    if (
      row.bottom <= box.top ||
      row.top >= box.bottom ||
      box.right <= row.left ||
      row.right <= box.left
    )
      return undefined;
    const lift = box.bottom - row.top;
    const room = box.top - feed.getBoundingClientRect().top;
    pill.style.translate = `0 max(${-room}px, calc(${-lift}px - 2 * var(--spacing)))`;
    const restore = () => {
      pill.style.translate = "";
    };
    feed.addEventListener("scroll", restore, { once: true });
    heading.addEventListener("blur", restore, { once: true });
    return () => {
      feed.removeEventListener("scroll", restore);
      heading.removeEventListener("blur", restore);
      restore();
    };
  }, [scroller]);
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center">
      <button
        ref={button}
        type="button"
        onPointerDown={(event) => event.preventDefault()}
        onClick={(event) => onPress(event.currentTarget === document.activeElement)}
        className={`pointer-events-auto inline-flex h-7 items-center gap-1 rounded-full border border-line-strong bg-raised ps-2 pe-3 text-small hover:bg-lit ${FOCUS}`}
      >
        <Icon icon={ChevronDown} />
        {t("feed.toEnd")}
      </button>
    </div>
  );
}

function useFind(
  id: string,
  scroller: RefObject<HTMLElement | null>,
  followed: RefObject<Followed | undefined>,
) {
  const [asked, setAsked] = useState(0);
  const find = use(FindRequest);
  const newest = useRef(false);
  const open = useCallback(
    (fresh = false) => {
      newest.current = fresh;
      closeSide(id);
      setAsked((turn) => turn + 1);
    },
    [id],
  );
  useEffect(() => find?.listen(id, open), [id, find, open]);
  // A newly opened feed has not reached its first resize observation yet.
  // Place it once the space for the Find bar has been added.
  useLayoutEffect(() => {
    if (!asked) return;
    followed.current?.hold(true);
    const feed = scroller.current;
    if (newest.current && feed) feed.scrollTo({ top: feed.scrollHeight, behavior: "instant" });
    newest.current = false;
  }, [asked, scroller, followed]);
  const closeFind = () => {
    setAsked(0);
    followed.current?.hold(false);
    document.getElementById(COMPOSER_FIELD)?.focus({ preventScroll: true });
  };
  useFindKeys(scroller, { open: asked > 0, onAsk: open, onClose: closeFind });
  return { asked, finding: asked > 0, closeFind };
}

// Sending brings the person's words into view even if they were reading an older entry.
function useEndOnOwn(feed: readonly FeedItem[], followed: RefObject<Followed | undefined>) {
  const own = ownEntries(feed);
  const before = useRef(own);
  useLayoutEffect(() => {
    if (own > before.current) followed.current?.toEnd("entry");
    before.current = own;
  }, [own, followed]);
}

const liveRun = (item: FeedItem) => item.kind === "run" && item.live === true;

/** The activity feed, newest at the bottom. It opens on its newest entry and follows it. */
export function Feed({ application }: { readonly application: Application }) {
  const { t } = useTranslation();
  const scroller = useRef<HTMLElement>(null);
  const followed = useRef<Followed>(undefined);
  const [atEnd, setAtEnd] = useState(true);
  useEffect(() => {
    const feed = scroller.current;
    if (feed === null) return undefined;
    const now = followNewest(feed, setAtEnd);
    followed.current = now;
    return now.stop;
  }, []);
  // A press with the keyboard removes the button that had the focus, so the message box takes it.
  const toEnd = (byKeys: boolean) => {
    followed.current?.toEnd("button");
    if (byKeys) document.getElementById(COMPOSER_FIELD)?.focus({ preventScroll: true });
  };
  const marks = useMemo(() => marksOf(application.feed), [application.feed]);
  // T3 Code keeps following live work even when the person opens an earlier run.
  const keepPlace: Keep = (kind) => {
    followed.current?.keep(kind === "finishedRun" && application.feed.some(liveRun));
  };
  const goTo = ({ index }: RailMark) => {
    const entry = scroller.current?.firstElementChild?.children[index];
    if (entry !== undefined) followed.current?.goTo(entry);
  };
  const { asked, finding, closeFind } = useFind(application.id, scroller, followed);
  // After find's own effect: this reads the layout, and a feed find is about to hold needs
  // Chromium's anchoring on before that.
  useLayoutEffect(() => followed.current?.settle());
  useEndOnOwn(application.feed, followed);
  // Keep the space while the person reads the results. Resizing when Scroll to end disappears
  // interrupts its smooth move, and keeping the space on another run can hide its heading.
  const room =
    "has-[[data-part=step]:focus-within_[role=link]]:mb-11 has-[[data-part=step]:focus-within_[role=link]]:scroll-pb-0";
  // Leave nothing behind the button while reading a step, or a card that waits for a yes or a no.
  // Clipping keeps the scroll range stable.
  const clear =
    atEnd || finding
      ? ""
      : "has-[[data-reading-step],[data-part=approval],[data-part=site-ask]]:[clip-path:inset(0_0_--spacing(10))]";
  // Chromium's scroll anchoring followed text a late font moved inside its lines, and pulled the
  // feed 1 to 1.5 px back from its end in some runs. While it follows, the feed keeps its own place.
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <section
        ref={scroller}
        data-part="feed"
        aria-label={t("workspace.activity")}
        // The padding keeps a control the keyboard reaches clear of Scroll to end.
        className={`min-h-0 flex-1 scroll-pb-10 overflow-y-auto ${room} ${clear} ${finding ? "scroll-pt-16" : ""}`}
      >
        <FeedPosition value={followed}>
          <KeepPlace value={keepPlace}>
            <WaitingNow value={waitingNow(application.feed)}>
              <Entries feed={application.feed} finding={finding} />
            </WaitingNow>
          </KeepPlace>
        </FeedPosition>
      </section>
      <SentSaid feed={application.feed} />
      <Rail feed={scroller} marks={marks} onGo={goTo} />
      <Announcer feed={application.feed} waiting={application.waiting} scroller={scroller} />
      {/* Find has the feed's place while its bar is open, so Scroll to end waits, as T3 Code's. */}
      {atEnd || finding ? null : <ToEnd scroller={scroller} onPress={toEnd} />}
      {finding ? <FindBar feed={scroller} asked={asked} onClose={closeFind} /> : null}
    </div>
  );
}
