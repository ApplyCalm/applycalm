import { ChevronDown, ChevronUp, type LucideIcon } from "lucide-react";
import {
  type KeyboardEvent,
  type MouseEvent,
  type RefObject,
  type SetStateAction,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { CutText, IconButton } from "@applycalm/ui";
import { useLanguage, useLocale } from "../i18n.ts";
import {
  FEWEST_MARKS,
  keyTo,
  markAt,
  type RailMark,
  stepsFrom,
  stripCount,
  stripOf,
  stripsOf,
  topPercent,
} from "./rail.ts";
import { NOT_SEEN, type Seen, watchSeen } from "./rail-view.ts";
import { wheelToFeed } from "./rail-wheel.ts";
import { bodyOf, titleOf } from "./rail-words.ts";

type FeedRef = RefObject<HTMLElement | null>;

interface RailProps {
  readonly feed: FeedRef;
  readonly marks: readonly RailMark[];
  readonly onGo: (mark: RailMark) => void;
}

function useSeen(feed: FeedRef, marks: readonly RailMark[]): Seen {
  const [seen, setSeen] = useState(NOT_SEEN);
  useEffect(() => {
    const scroller = feed.current;
    return scroller === null ? undefined : watchSeen(scroller, marks, setSeen);
  }, [feed, marks]);
  return seen;
}

/** The rail's height as drawn, which says how many strips it has room for. */
function useHeight() {
  const [height, setHeight] = useState(0);
  const measure = useCallback((rail: HTMLDivElement | null) => {
    if (rail === null) return undefined;
    const sizes = new ResizeObserver(([entry]) => {
      if (entry !== undefined) setHeight(entry.contentRect.height);
    });
    sizes.observe(rail);
    return () => sizes.disconnect();
  }, []);
  return [height, measure] as const;
}

/** The feed is the rail's sibling, so a wheel over the rail would scroll nothing by itself. */
function useWheel(feed: FeedRef) {
  return useCallback(
    (rail: HTMLDivElement | null) => {
      if (rail === null) return undefined;
      const turn = (event: WheelEvent) => {
        if (feed.current !== null) wheelToFeed(event, feed.current);
      };
      rail.addEventListener("wheel", turn, { passive: false });
      return () => rail.removeEventListener("wheel", turn);
    },
    [feed],
  );
}

// A strip's width by how far it lies from the one in hand, as T3 Code's lens: 24, 16, 10 and 8 px.
const WIDTHS = ["w-6", "w-4", "w-2.5", "w-2"] as const;
const AT_REST = 3;

function stripLook(lit: boolean, distance: number): string {
  const width = WIDTHS[Math.min(distance, AT_REST)] ?? "w-2";
  if (distance === 0) return `${width} bg-ink`;
  return `${width} ${lit ? "bg-ink-muted" : "bg-line-strong"}`;
}

/** The card beside the mark in hand. It shows only, and the strip keeps the pointer under it. */
function Preview({ mark, top }: { readonly mark: RailMark; readonly top: number }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const body = bodyOf(mark, useLanguage());
  return (
    <span
      data-part="rail-preview"
      className="pointer-events-none absolute start-8 flex w-80 -translate-y-1/2 flex-col gap-1 rounded-card border border-line bg-raised p-3 text-start shadow-menu"
      style={{ top: `${top}%` }}
    >
      <CutText text={titleOf(mark, t, locale)} className="block text-body font-medium text-ink" />
      {body === undefined ? null : (
        <span
          // An address reads from the left in both languages, as the site's card writes it.
          dir={mark.item.kind === "site" ? "ltr" : "auto"}
          className="line-clamp-3 [text-align:-webkit-match-parent] text-body font-normal break-words text-ink-muted"
        >
          {body}
        </span>
      )}
    </span>
  );
}

interface MarksProps extends RailProps {
  readonly seen: Seen;
  readonly strips: number;
}

/** The keys of the marks' button, as T3 Code's: arrows, Home and End move, Enter and Space go. */
function useMarks({ marks, seen, onGo }: MarksProps) {
  const [held, setHeld] = useState<number>();
  const active = held !== undefined && held < marks.length ? held : undefined;
  const mark = active === undefined ? undefined : marks[active];
  // With no mark in hand the button names the one being read, and the keys act on that one.
  const named = mark ?? marks[seen.current ?? 0];
  const keys = (event: KeyboardEvent) => {
    const to = keyTo(event.key, active ?? seen.current ?? 0, marks.length - 1);
    if (to === undefined && event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    if (to !== undefined) setHeld(to);
    else if (named !== undefined) onGo(named);
  };
  // In the capture phase, so that Escape closes the preview and find stays open.
  const escape = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || mark === undefined || event.defaultPrevented) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    event.stopPropagation();
    setHeld(undefined);
  };
  const focus = () => setHeld((now) => now ?? seen.current ?? 0);
  return { active, mark, named, setHeld, keys, escape, focus };
}

/** Whether a press began on the rail, as T3 Code's pressedOnStripRef: its drag moves the preview. */
function usePressed() {
  const pressed = useRef(false);
  const begin = () => {
    if (pressed.current) return;
    pressed.current = true;
    // A release outside the window can send no mouseup, so a move with no button ends it too.
    const check = (event: globalThis.MouseEvent) => {
      if (event.buttons !== 0) return;
      removeEventListener("mouseup", check);
      removeEventListener("mousemove", check);
      pressed.current = false;
    };
    addEventListener("mouseup", check);
    addEventListener("mousemove", check);
  };
  return [pressed, begin] as const;
}

/** The pointer on the marks' button: its height picks the mark in hand, and a press goes to it. */
function usePointer(
  { marks, onGo }: RailProps,
  named: RailMark | undefined,
  setHeld: (held: SetStateAction<number | undefined>) => void,
) {
  const box = useRef<HTMLSpanElement>(null);
  const [pressed, begin] = usePressed();
  const under = (event: MouseEvent<HTMLElement>) =>
    box.current === null
      ? undefined
      : markAt(event.clientY, box.current.getBoundingClientRect(), marks.length);
  const handlers = {
    onMouseDown: (event: MouseEvent<HTMLElement>) => {
      event.preventDefault();
      begin();
    },
    onMouseLeave: () => setHeld(undefined),
    // A drag that began in the feed's words is a selection, and opens no preview on its way.
    onMouseMove: (event: MouseEvent<HTMLElement>) => {
      if (event.buttons === 0 || pressed.current) setHeld(under(event));
    },
    onClick: (event: MouseEvent<HTMLElement>) => {
      // A press that says no place, as a screen reader's, goes to the mark the button names.
      const to = event.detail === 0 ? named : marks[under(event) ?? -1];
      if (to !== undefined) onGo(to);
      if (event.detail !== 0) event.currentTarget.blur();
    },
  };
  return { box, handlers };
}

/**
 * The mark in hand, for a screen reader: a change of the button's name alone is not read out, and
 * two cards of one kind share a name.
 */
function Said({ mark, turn }: { readonly mark: RailMark | undefined; readonly turn: number }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const language = useLanguage();
  const body = mark === undefined ? undefined : bodyOf(mark, language);
  return (
    <span data-part="rail-said" aria-live="polite" className="sr-only">
      {mark === undefined ? null : (
        // A new element for each mark, so that one worded as the last is said too.
        <span key={turn}>
          <span className="block">{titleOf(mark, t, locale)}</span>
          {body === undefined ? null : <span className="block">{body}</span>}
        </span>
      )}
    </span>
  );
}

// The rail lies on the pane's edge, so its focus ring is drawn inside it.
const RING = "outline-accent focus-visible:outline-2 focus-visible:-outline-offset-2";

/** One button for every mark, as T3 Code's: the pointer's height or the keys pick the mark. */
function Marks(props: MarksProps) {
  const { marks, seen, strips } = props;
  const { t } = useTranslation();
  const locale = useLocale();
  const { active, mark, named, setHeld, keys, escape, focus } = useMarks(props);
  const { box, handlers } = usePointer(props, named, setHeld);
  const inHand = active === undefined ? undefined : stripOf(active, marks.length, strips);
  return (
    <>
      <button
        type="button"
        data-part="rail-marks"
        data-current={seen.current}
        aria-label={
          named === undefined ? undefined : t("rail.goTo", { text: titleOf(named, t, locale) })
        }
        // A pixel past each end, so that the first and the last strip lie inside the button.
        className={`absolute inset-x-0 -inset-y-px cursor-pointer rounded-chip before:absolute before:inset-x-0 before:-inset-y-1 ${RING}`}
        onBlur={() => setHeld(undefined)}
        onFocus={focus}
        onKeyDownCapture={escape}
        onKeyDown={keys}
        {...handlers}
      >
        <span ref={box} className="pointer-events-none absolute inset-x-0 inset-y-px">
          {stripsOf(marks, seen.lit, strips).map((strip, index) => (
            <span
              key={strip.entry}
              aria-hidden="true"
              data-mark={strip.entry}
              data-lit={strip.lit}
              className={`absolute start-0 h-0.5 -translate-y-1/2 rounded-full transition-[width] duration-150 motion-reduce:transition-none ${stripLook(strip.lit, inHand === undefined ? AT_REST : Math.abs(index - inHand))}`}
              style={{ top: `${topPercent(index, strips)}%` }}
            />
          ))}
          {mark === undefined || active === undefined ? null : (
            <Preview mark={mark} top={topPercent(active, marks.length)} />
          )}
        </span>
      </button>
      <Said mark={mark} turn={active ?? -1} />
    </>
  );
}

interface StepProps {
  readonly icon: LucideIcon;
  readonly name: string;
  readonly place: string;
  readonly to: RailMark | undefined;
  readonly onGo: (mark: RailMark) => void;
}

/**
 * T3 Code's "Previous turn" and "Next turn". Beside a strip this narrow they are the keyboard's,
 * as T3 Code's are, and the pointer goes through them to the feed. A step with nowhere to go says
 * so and keeps the focus: one that turned itself off would drop the keyboard out of the rail.
 */
function Step({ icon, name, place, to, onGo }: StepProps) {
  return (
    <IconButton
      icon={icon}
      name={name}
      size="small"
      aria-disabled={to === undefined ? true : undefined}
      onClick={() => (to === undefined ? undefined : onGo(to))}
      // The rail lies on the pane's edge, so the ring is drawn inside the step, as the marks' is.
      className={`pointer-events-none absolute start-0 opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 focus-visible:-outline-offset-2! aria-disabled:text-line-strong motion-reduce:transition-none ${place}`}
    />
  );
}

// Eight px for each mark after the first, as T3 Code's, clear of the room the find bar and the
// steps take above and under the rail. A feed too short for that room still leaves the two steps
// theirs, 26 px each.
const heightOf = (marks: number): string =>
  `min(${(marks - 1) * 0.5}rem, max(4rem, calc(100% - 12rem)), calc(100% - 3.25rem))`;

/**
 * T3 Code's turn rail (TimelineMinimap.tsx), at the feed's start edge: a strip for each place the
 * person spoke or was asked, lit while its turn is in view, which goes to that place.
 */
export function Rail({ feed, marks, onGo }: RailProps) {
  const { t } = useTranslation();
  const seen = useSeen(feed, marks);
  const [height, measure] = useHeight();
  const wheel = useWheel(feed);
  if (marks.length < FEWEST_MARKS) return null;
  const steps = stepsFrom(seen, marks.length);
  const before = steps.before === undefined ? undefined : marks[steps.before];
  const after = steps.after === undefined ? undefined : marks[steps.after];
  return (
    <div
      ref={wheel}
      data-part="rail"
      // Eight px, T3 Code's strip for a narrow inset, which the strips fill at rest. It lies over
      // the find bar and Scroll to end, as T3 Code's, so that they do not cut the preview.
      className="group pointer-events-none absolute inset-y-0 start-0 z-10 w-2 select-none"
    >
      <div
        ref={measure}
        className="pointer-events-auto absolute inset-x-0 top-1/2 -translate-y-1/2"
        style={{ height: heightOf(marks.length) }}
      >
        <Step
          icon={ChevronUp}
          name={t("rail.previous")}
          place="bottom-full mb-1.5"
          to={before}
          onGo={onGo}
        />
        <Marks
          feed={feed}
          marks={marks}
          seen={seen}
          strips={stripCount(marks.length, height)}
          onGo={onGo}
        />
        <Step
          icon={ChevronDown}
          name={t("rail.next")}
          place="top-full mt-1.5"
          to={after}
          onGo={onGo}
        />
      </div>
    </div>
  );
}
