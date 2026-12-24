// One run of the agent in the feed, and its steps. A step opens as T3 Code's work row does
// (TimelineWorkEntryRow.tsx) when its detail is cut or the search has links to show.
import { Collapsible } from "@base-ui/react/collapsible";
import { ChevronRight, CircleAlert, CirclePause, LoaderCircle } from "lucide-react";
import {
  use,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { useTranslation } from "react-i18next";
import { duration } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { latestMoves } from "../latest.ts";
import type { FeedItem, RunRow } from "../preview/model.ts";
import { FOCUS, Icon } from "@applycalm/ui";
import { rowWords } from "./call-words.ts";
import { When } from "./When.tsx";
import { FeedPosition } from "./feed-follow.ts";
import { KeepPlace } from "./feed-follow.ts";
import type { Fold } from "./feed-parts.ts";
import { useRunActions } from "./run-actions.ts";
import { WaitingNow } from "./use-approval-answer.ts";

function SearchLinks({
  links,
  expanded,
}: {
  readonly links: readonly string[];
  readonly expanded: boolean;
}) {
  const { t } = useTranslation();
  const open = useRunActions()?.openSearchLink;
  const [visits] = useState(latestMoves);
  const [failed, setFailed] = useState(false);
  // Closing the step hides its links but must keep the result of the latest click.
  if (!expanded) return null;
  async function visit(link: string) {
    // The last free tab can still be starting when the next result is refused.
    const latest = visits.begin();
    try {
      const opened = await open?.(link);
      if (latest()) setFailed(!opened);
    } catch {
      if (latest()) setFailed(true);
    }
  }
  return (
    <div className="col-start-3 col-end-5 mt-1 min-w-0 text-small">
      <ul aria-label={t("feed.searchLinks")} className="flex flex-col gap-1">
        {links.map((link) => (
          <li key={link} className="min-w-0">
            <button
              type="button"
              role="link"
              title={t("feed.openSource")}
              onClick={() => void visit(link)}
              className={`min-h-6 max-w-full rounded-control text-start text-accent underline underline-offset-2 ${FOCUS}`}
            >
              <bdi dir="ltr" className="wrap-anywhere">
                {link}
              </bdi>
            </button>
          </li>
        ))}
      </ul>
      {failed ? (
        <p role="alert" className="mt-1 text-danger">
          {t("feed.sourceFailed")}
        </p>
      ) : null}
    </div>
  );
}

/** Whether the step's line cuts its detail. An open step has no cut line, and keeps its answer. */
function useCut(open: boolean, text: string | undefined) {
  const detail = useRef<HTMLElement>(null);
  const [cut, setCut] = useState(false);
  const feed = useContext(FeedPosition);
  // The focused step can grow past the bottom of the feed when the person opens it.
  useLayoutEffect(() => {
    const button = detail.current?.parentElement;
    // The links belong to the step, outside its toggle.
    if (open && button && button === document.activeElement)
      feed?.current?.revealStep(button.parentElement ?? button);
  }, [open, feed]);
  // The first named field can arrive after the step, when there was no detail to observe.
  useLayoutEffect(() => {
    const words = detail.current;
    const line = words?.parentElement;
    if (!words || !line || open || text === undefined) return undefined;
    const measure = () => {
      // The chevron must not be the reason the text still needs it after a resize.
      const chevron = words.nextElementSibling;
      const extra = chevron
        ? chevron.getBoundingClientRect().width +
          Number.parseFloat(getComputedStyle(line).columnGap)
        : 0;
      setCut(words.scrollWidth > words.clientWidth + extra);
    };
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(words);
    return () => sizes.disconnect();
  }, [open, text]);
  return { detail, cut };
}

/**
 * A press on an open step's detail is the person's, to select its words and copy them, and
 * closes nothing, as a press on T3 Code's opened output (`stopRowToggle`).
 */
const keepOpen = (event: MouseEvent<HTMLElement>) => event.stopPropagation();

// The step's words stand whole beside a detail that is cut. In a narrow pane they wrap, and leave
// the line's other parts their place: the time, the mark, the detail's start, the chevron and gaps.
const LABEL = "shrink-0 max-w-[calc(100%-var(--spacing-time)-21*var(--spacing))]";

interface StepProps {
  readonly row: RunRow;
  readonly live: boolean;
  readonly open: boolean;
  readonly onToggle: () => void;
}

function useStepButton(
  { row, open, onToggle }: StepProps,
  detail: string | undefined,
  cut: boolean,
) {
  // Refocusing an open step on pointer down must leave the label under the pointer.
  const [reading, setReading] = useState(false);
  const toggle = () => {
    setReading(!open && row.links === undefined);
    onToggle();
  };
  // A step that shows all it has on its line opens nothing, so it is no button.
  const opens = row.links !== undefined || (detail !== undefined && (cut || open));
  const byKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || (event.key !== "Enter" && event.key !== " "))
      return;
    event.preventDefault();
    toggle();
  };
  const button = opens
    ? { role: "button", tabIndex: 0, "aria-expanded": open, onClick: toggle, onKeyDown: byKeys }
    : {};
  return { button, opens, reading, onBlur: () => setReading(false) };
}

/** What stands before a step's words: that its call did not go, or that the turn is at work. */
function StepMark({ live, failed }: { readonly live: boolean; readonly failed: boolean }) {
  const { t } = useTranslation();
  // Nothing goes on while a card waits for the person, so nothing turns.
  const waits = use(WaitingNow) !== "";
  if (failed)
    return (
      <>
        <Icon icon={CircleAlert} className="text-attention" />
        <span className="sr-only">{t("feed.notDone")}</span>
      </>
    );
  if (!live) return null;
  if (waits) return <Icon icon={CirclePause} className="text-attention" />;
  return (
    <Icon icon={LoaderCircle} className="animate-spin text-accent motion-reduce:animate-none" />
  );
}

function Step(props: StepProps) {
  const { row, live } = props;
  const { t } = useTranslation();
  const words = rowWords(t, row);
  // The reason a call was refused is what its row is for, so it stands whole from the start.
  const refused = "did" in row && row.came !== "done";
  // An act whose page then tried to send its form went, so its row has a reason and no mark.
  const failed = refused && row.came !== "pageSends";
  const open = props.open || refused;
  const { detail, cut } = useCut(open, words.detail);
  const { button, opens, reading, onBlur } = useStepButton(props, words.detail, cut);
  // A reason stands closer to its own call than to the row after it.
  const layout = open
    ? `col-span-full grid grid-cols-subgrid ${refused ? "pb-1" : "gap-y-1"}`
    : "flex";
  // A question can follow even a live step. Leave room for its gap, padding and heading.
  return (
    <li
      data-part="step"
      data-reading-step={reading ? "" : undefined}
      onBlur={onBlur}
      className={
        open
          ? "grid grid-cols-[auto_auto_minmax(0,1fr)_auto] gap-x-2 scroll-mt-2 scroll-mb-16"
          : undefined
      }
    >
      <div
        {...button}
        className={`${layout} min-h-6 items-baseline gap-x-2 text-small ${opens ? `rounded-control ${FOCUS}` : ""}`}
      >
        <When at={row.at} />
        <span className={`w-4 shrink-0 ${open ? "mt-0.5 self-start" : "self-center"}`}>
          <StepMark live={live} failed={failed} />
        </span>
        <span className={open || words.detail === undefined ? "min-w-0" : LABEL}>
          {words.label}
        </span>
        {words.detail === undefined ? null : (
          <bdi
            ref={detail}
            onClick={open ? keepOpen : undefined}
            className={`min-w-0 text-ink-muted ${open ? "col-start-3 row-start-2 cursor-text break-words whitespace-pre-wrap select-text [text-align:-webkit-match-parent] [unicode-bidi:plaintext]" : "truncate"}`}
          >
            {words.detail}
          </bdi>
        )}
        {opens ? (
          <Icon
            icon={ChevronRight}
            pointing
            className={`ms-auto mt-0.5 self-start text-ink-muted transition-transform duration-150 motion-reduce:transition-none ${open ? "rotate-90 rtl:-rotate-90" : ""}`}
          />
        ) : null}
      </div>
      {row.links ? <SearchLinks links={row.links} expanded={open} /> : null}
    </li>
  );
}

interface RunProps {
  readonly item: Extract<FeedItem, { kind: "run" }>;
  /** How the run stands in its feed: at work, stopped by the person, the last one. */
  readonly fold: Fold;
  readonly open: boolean;
  /** The person opened or closed the run. The feed keeps it, as the run's helpers go by it too. */
  readonly onPress: (open: boolean) => void;
}

function useRunLabel({ item, fold }: Pick<RunProps, "item" | "fold">) {
  const { t } = useTranslation();
  const locale = useLocale();
  if (item.seconds === null) return t("workspace.activity");
  const time = duration(item.seconds, locale);
  if (fold.live)
    return item.stopping ? t("composer.stopping") : t("feed.working", { duration: time });
  return fold.stopped
    ? t("feed.stoppedAfter", { duration: time })
    : t("feed.worked", { duration: time });
}

/**
 * One run of the agent. A finished run folds into one line, and one the person stopped stays
 * open until a newer run starts and says who stopped it, as in T3 Code (`deriveTurnFolds`).
 */
export function Run({ item, fold, open, onPress }: RunProps) {
  const label = useRunLabel({ item, fold });
  // The open steps are kept here, so they are still open when the run is folded and opened again.
  const [steps, setSteps] = useState<ReadonlySet<number>>(new Set());
  const keepPlace = useContext(KeepPlace);
  const last = item.steps.length - 1;
  const toggle = (index: number) =>
    setSteps((before) => {
      const now = new Set(before);
      if (!now.delete(index)) now.add(index);
      return now;
    });
  return (
    <Collapsible.Root
      data-part="run"
      open={open}
      onOpenChange={(now) => {
        keepPlace(fold.live ? "liveRun" : "finishedRun");
        onPress(now);
      }}
    >
      <Collapsible.Trigger
        className={`group flex h-7 items-center gap-2 rounded-control text-start text-small text-ink-muted hover:text-ink ${FOCUS}`}
      >
        <When at={item.at} />
        <Icon
          icon={ChevronRight}
          pointing
          className="group-data-panel-open:rotate-90 rtl:group-data-panel-open:-rotate-90"
        />
        {label}
      </Collapsible.Trigger>
      {/* A search result can arrive while the run is folded. Keep its step's state. */}
      <Collapsible.Panel keepMounted={item.steps.some((row) => row.links !== undefined)}>
        <ol className="flex flex-col gap-1 pt-1">
          {item.steps.map((row, index) => (
            <Step
              key={`${"did" in row ? row.did : row.step}-${index}`}
              row={row}
              live={item.live === true && index === last}
              open={steps.has(index)}
              onToggle={() => toggle(index)}
            />
          ))}
        </ol>
      </Collapsible.Panel>
    </Collapsible.Root>
  );
}
