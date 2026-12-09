// One run of the agent in the feed, and its steps. A step opens as T3 Code's work row does
// (TimelineWorkEntryRow.tsx): only when its line cuts what it says, by a press, Enter or Space.
import { Collapsible } from "@base-ui/react/collapsible";
import { ChevronRight, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { duration } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import type { FeedItem, StepRow } from "../preview/model.ts";
import { FOCUS, Icon } from "@applycalm/ui";
import { When } from "./When.tsx";
import { stepWords } from "./words.ts";

/** Whether the step's line cuts its detail. An open step has no cut line, and keeps its answer. */
function useCut(open: boolean) {
  const detail = useRef<HTMLElement>(null);
  const [cut, setCut] = useState(false);
  useEffect(() => {
    const words = detail.current;
    if (words === null || open) return undefined;
    const measure = () => setCut(words.scrollWidth > words.clientWidth);
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(words);
    return () => sizes.disconnect();
  }, [open]);
  return { detail, cut };
}

/** A press on words the person selected in an open step is theirs to copy, and closes nothing. */
function keepSelection(event: MouseEvent<HTMLElement>) {
  const selection = getSelection();
  if (selection === null || selection.isCollapsed) return;
  if (event.currentTarget.contains(selection.anchorNode)) event.stopPropagation();
}

interface StepProps {
  readonly row: StepRow;
  readonly live: boolean;
  readonly open: boolean;
  readonly onToggle: () => void;
}

function Step({ row, live, open, onToggle }: StepProps) {
  const { t } = useTranslation();
  const { detail, cut } = useCut(open);
  // A step that shows all it has on its line opens nothing, so it is no button.
  const opens = row.detail !== undefined && (cut || open);
  const byKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || (event.key !== "Enter" && event.key !== " "))
      return;
    event.preventDefault();
    onToggle();
  };
  const button = opens
    ? { role: "button", tabIndex: 0, "aria-expanded": open, onClick: onToggle, onKeyDown: byKeys }
    : {};
  return (
    <li data-part="step">
      <div
        {...button}
        className={`flex min-h-6 items-baseline gap-2 text-small ${opens ? `rounded-control ${FOCUS}` : ""}`}
      >
        <When at={row.at} />
        <span className={`w-4 shrink-0 ${open ? "mt-0.5 self-start" : "self-center"}`}>
          {live ? (
            <Icon
              icon={LoaderCircle}
              className="animate-spin text-accent motion-reduce:animate-none"
            />
          ) : null}
        </span>
        <span className="shrink-0">{stepWords(t, row.step)}</span>
        {row.detail === undefined ? null : (
          <bdi
            ref={detail}
            onClick={open ? keepSelection : undefined}
            className={`min-w-0 text-ink-muted ${open ? "break-words whitespace-pre-wrap select-text" : "truncate"}`}
          >
            {row.detail}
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
    </li>
  );
}

/** One run of the agent. A finished run folds into one line, as in T3 Code. */
export function Run({ item }: { readonly item: Extract<FeedItem, { kind: "run" }> }) {
  const { t } = useTranslation();
  const language = useLanguage();
  // The open steps are kept here, so they are still open when the run is folded and opened again.
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  const live = item.live === true;
  const time = duration(item.seconds, language);
  const last = item.steps.length - 1;
  const toggle = (index: number) =>
    setOpen((before) => {
      const now = new Set(before);
      if (!now.delete(index)) now.add(index);
      return now;
    });
  return (
    <Collapsible.Root data-part="run" defaultOpen={live}>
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
            <Step
              key={`${row.step}-${index}`}
              row={row}
              live={live && index === last}
              open={open.has(index)}
              onToggle={() => toggle(index)}
            />
          ))}
        </ol>
      </Collapsible.Panel>
    </Collapsible.Root>
  );
}
