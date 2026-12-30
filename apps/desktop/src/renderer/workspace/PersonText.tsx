// What the person wrote, as T3 Code draws a message of one's own (TimelineUserMessageRow.tsx):
// at the end side, joined to the person's messages around it, and cut with a fade when long.
import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { FeedItem } from "../preview/model.ts";
import { ContentText, FOCUS, Icon } from "@applycalm/ui";
import { CornerUpRight } from "lucide-react";
import { CopyMessage } from "./CopyMessage.tsx";
import { KeepPlace } from "./feed-follow.ts";
import { ApplicationLink } from "./ApplicationLink.tsx";
import { FieldChips } from "./FieldChips.tsx";
import { hasFiles, type Join } from "./feed-parts.ts";
import { FIND_FOLD, FIND_OPENS } from "./find-marks.ts";
import { MentionChips } from "./MentionChips.tsx";
import { QueuedRow, useIsEdited } from "./QueuedRow.tsx";
import { partsOf } from "./quote.ts";
import { RewindMessage } from "./RewindMessage.tsx";
import { SentFiles } from "./SentFiles.tsx";
import { SetAside } from "./set-aside.ts";

type Person = Extract<FeedItem, { kind: "person" }>;

// T3 Code cuts a long message at 11rem (`max-h-44`), and only one at least twice that tall, so
// that opening it at least doubles what showed (useTallEnoughToFold.ts).
const CUT_REM = 11;

/** Whether the words it is put on stand at least twice as tall as the cut. */
function useTall() {
  const words = useRef<HTMLDivElement>(null);
  const [tall, setTall] = useState(false);
  // Before the first paint, so a long message is never drawn whole and then cut.
  useLayoutEffect(() => {
    const element = words.current;
    if (element === null) return undefined;
    const measure = () => {
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
      setTall(element.offsetHeight >= CUT_REM * 2 * rem);
    };
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(element);
    return () => sizes.disconnect();
  }, []);
  return { words, tall };
}

const OWN = "text-body wrap-anywhere whitespace-pre-wrap [unicode-bidi:plaintext]";

/** Words of the agent's that the person answers. */
function Quoted({ text }: { readonly text: string }) {
  return (
    <blockquote className="border-s-2 border-line-strong ps-3 text-small text-ink-muted">
      <ContentText className="wrap-anywhere whitespace-pre-wrap [unicode-bidi:plaintext]">
        {text}
      </ContentText>
    </blockquote>
  );
}

/** The words with what they quote, or each comment on the CV under the line it is about. */
function Said({ item: { text, comments } }: { readonly item: Person }) {
  if (comments === undefined)
    return (
      <div className="flex flex-col gap-2">
        {partsOf(text).map((part, at) =>
          part.quote ? (
            // The parts of a message never move, so a part's place names it.
            <Quoted key={at} text={part.text} />
          ) : (
            <ContentText key={at} className={OWN}>
              {part.text}
            </ContentText>
          ),
        )}
      </div>
    );
  return (
    <div className="flex flex-col gap-4">
      {comments.map((comment, at) => (
        // The comments of a message never move, so a comment's place names it.
        <div key={`${at} ${comment.line}`} className="flex flex-col gap-2">
          <Quoted text={comment.line} />
          <ContentText className={OWN}>{comment.text}</ContentText>
        </div>
      ))}
    </div>
  );
}

/** The message's words, cut at 11rem with a fade when they are long, and a button for the rest. */
function Words({ item }: { readonly item: Person }) {
  const { t } = useTranslation();
  const [whole, setWhole] = useState(false);
  const { words, tall } = useTall();
  const cut = tall && !whole;
  const fold = useRef<HTMLDivElement>(null);
  // Find opens a cut message before it goes to words in the cut part, as T3 Code's find does.
  useEffect(() => {
    const element = fold.current;
    if (element === null) return undefined;
    const open = () => setWhole(true);
    element.addEventListener(FIND_OPENS, open);
    return () => element.removeEventListener(FIND_OPENS, open);
  }, []);
  const button = useRef<HTMLButtonElement>(null);
  const pressed = useRef(false);
  // Cut again, a message taller than the feed's view ends over the place the person pressed, so
  // the button they pressed comes back into view, a row's gap clear of the view's edge.
  useLayoutEffect(() => {
    if (pressed.current && !whole) button.current?.scrollIntoView({ block: "nearest" });
    pressed.current = false;
  }, [whole]);
  const keepPlace = useContext(KeepPlace);
  const press = () => {
    keepPlace("message");
    pressed.current = true;
    setWhole((now) => !now);
  };
  return (
    <>
      <div
        ref={fold}
        {...(cut ? { [FIND_FOLD]: "" } : {})}
        className={
          cut ? "max-h-44 overflow-hidden mask-b-from-[calc(100%_-_--spacing(7))]" : undefined
        }
      >
        <div ref={words}>
          <Said item={item} />
        </div>
      </div>
      {tall ? (
        <div className="mt-1 flex justify-end">
          <button
            ref={button}
            type="button"
            aria-expanded={whole}
            onClick={press}
            className={`h-7 scroll-my-4 rounded-control text-small text-ink-muted hover:text-ink ${FOCUS}`}
          >
            {whole ? t("feed.showLess") : t("feed.showFull")}
          </button>
        </div>
      ) : null}
    </>
  );
}

const APPLICATION = "<application>";

/** That the agent of another application wrote the message, which the person sent on. */
function WrittenBy({ agentOf }: Required<Pick<Person, "agentOf">>) {
  const { t } = useTranslation();
  const named = agentOf !== "deleted";
  const words = named ? t("feed.byAgent", { application: APPLICATION }) : t("feed.byDeletedAgent");
  return (
    <p data-part="writer" className="text-end text-small text-pretty text-ink-muted">
      {words
        .split(/(<application>)/u)
        .map((part, at) =>
          named && part === APPLICATION ? <ApplicationLink key={at} to={agentOf} /> : part,
        )}
    </p>
  );
}

/** What a screen reader says before the words. */
function Whose({ item }: { readonly item: Person }) {
  const { t } = useTranslation();
  const aside = useContext(SetAside);
  if (item.agentOf !== undefined)
    return aside ? t("feed.agentMessageAside") : t("feed.agentMessage");
  return aside ? t("feed.yourMessageAside") : t("feed.yourMessage");
}

interface PersonTextProps {
  readonly item: Person;
  /** The person's messages right before and after this one, which it joins. */
  readonly join: Join | undefined;
}

// A message no turn has read has the dashed edge and no ground, as a queued one in T3 Code. One on
// its way into the turn at work looks as one the agent read, over the mark that says it waits.
const READ = "bg-sunken px-3 py-2";
// The padding is one step less, since the edge adds to the bubble's size.
const EDGE = "border border-dashed px-2.5 py-1.5";
const QUEUED = `${EDGE} border-line-strong`;
const EDITED = `${EDGE} border-link`;
// One set aside keeps its edge alone, so the messages the agent still reads stand out.
const ASIDE = "border border-line px-2.5 py-1.5 text-ink-muted";

/** What the person wrote, at the end side. Its end corners flatten toward a message it joins. */
export function PersonText({ item, join }: PersonTextProps) {
  const { t } = useTranslation();
  const { queued } = item;
  const steering = queued?.steering === true;
  const edited = useIsEdited(queued);
  const aside = useContext(SetAside);
  const read = aside ? ASIDE : READ;
  const ground = queued === undefined || steering ? read : edited ? EDITED : QUEUED;
  const before = join?.before === true ? "rounded-se-chip" : "";
  const after = join?.after === true ? "rounded-ee-chip" : "";
  return (
    <div className="flex justify-end ps-12">
      <div className="flex min-w-0 flex-col items-end gap-2">
        <SentFiles {...item} />
        <FieldChips fields={item.fields ?? []} className="justify-end" />
        <MentionChips mentions={item.mentions ?? []} />
        <div className="group/message relative max-w-full">
          <div data-from="person" className={`rounded-card ${ground} ${before} ${after}`}>
            <span className="sr-only">
              <Whose item={item} />
            </span>
            <Words item={item} />
          </div>
          <div className="absolute end-full bottom-2 flex gap-1 pe-1">
            <RewindMessage item={item} />
            <CopyMessage text={item.text} />
          </div>
        </div>
        {item.agentOf === undefined ? null : <WrittenBy agentOf={item.agentOf} />}
        {queued === undefined ? null : (
          <QueuedRow
            of={{ message: queued.message, sentAt: queued.sentAt, text: item.text }}
            steering={steering}
            filed={hasFiles(item)}
          />
        )}
        {item.steered ? (
          <p data-part="steered" className="flex items-center gap-1 text-small text-ink-muted">
            <Icon icon={CornerUpRight} pointing />
            {t("feed.steered")}
          </p>
        ) : null}
      </div>
    </div>
  );
}
