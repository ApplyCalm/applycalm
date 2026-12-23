// What the person wrote, as T3 Code draws a message of one's own (TimelineUserMessageRow.tsx):
// at the end side, joined to the person's messages around it, and cut with a fade when long.
import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { FeedItem } from "../preview/model.ts";
import { ContentText, FOCUS, Icon } from "@applycalm/ui";
import { FileQuestionMark } from "lucide-react";
import { FeedPictures } from "./FeedPictures.tsx";
import { DocumentList } from "./DocumentList.tsx";
import { KeepPlace } from "./feed-follow.ts";
import type { Join } from "./feed-parts.ts";
import { FIND_FOLD, FIND_OPENS } from "./find-marks.ts";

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

/** The words, or each comment on the CV under the line it is about, which is the agent's. */
function Said({ item: { text, comments } }: { readonly item: Person }) {
  const own = "text-body wrap-anywhere whitespace-pre-wrap [unicode-bidi:plaintext]";
  if (comments === undefined) return <ContentText className={own}>{text}</ContentText>;
  return (
    <div className="flex flex-col gap-4">
      {comments.map((comment, at) => (
        // The comments of a message never move, so a comment's place names it.
        <div key={`${at} ${comment.line}`} className="flex flex-col gap-2">
          <blockquote className="border-s-2 border-line-strong ps-3 text-small text-ink-muted">
            <ContentText className="wrap-anywhere whitespace-pre-wrap [unicode-bidi:plaintext]">
              {comment.line}
            </ContentText>
          </blockquote>
          <ContentText className={own}>{comment.text}</ContentText>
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

interface PersonTextProps {
  readonly item: Person;
  /** The person's messages right before and after this one, which it joins. */
  readonly join: Join | undefined;
}

/** What the person wrote, at the end side. Its end corners flatten toward a message it joins. */
export function PersonText({ item, join }: PersonTextProps) {
  const { t } = useTranslation();
  const before = join?.before === true ? "rounded-se-chip" : "";
  const after = join?.after === true ? "rounded-ee-chip" : "";
  return (
    <div className="flex justify-end ps-12">
      <div className="flex min-w-0 flex-col items-end gap-2">
        <FeedPictures pictures={item.pictures ?? []} />
        <DocumentList files={item.documents ?? []} />
        {item.otherFiles?.length ? (
          <div className="flex w-80 max-w-full flex-col gap-1 px-3 text-small">
            <ul aria-label={t("feed.otherFiles")} className="flex flex-col gap-2">
              {item.otherFiles.map(({ id, name }) => (
                <li key={id} className="flex min-w-0 items-start gap-2">
                  <Icon icon={FileQuestionMark} className="text-ink-muted" />
                  <bdi
                    dir="auto"
                    className="min-w-0 flex-1 wrap-anywhere [text-align:-webkit-match-parent]"
                  >
                    {name}
                  </bdi>
                </li>
              ))}
            </ul>
            <p className="text-ink-muted">{t("feed.otherFilesNote")}</p>
          </div>
        ) : null}
        <div data-from="person" className={`rounded-card bg-sunken px-3 py-2 ${before} ${after}`}>
          <span className="sr-only">{t("feed.yourMessage")}</span>
          <Words item={item} />
        </div>
      </div>
    </div>
  );
}
