// The agent picker's reasoning column and its speed, laid out as T3 Code's model picker lays out
// its effort column and its footer (ComposerModelEffort.tsx): rows that are radio buttons, with one
// stop for Tab, and Up, Down and a letter that move through them.
import { Check, Zap } from "lucide-react";
import { type KeyboardEvent, useId } from "react";
import { useTranslation } from "react-i18next";
import { Icon, typesLetter } from "@applycalm/ui";
import type { Agent } from "../../shared/job.ts";
import type { Choice } from "../settings/providers/CodexControls.tsx";
import type { EffortRow, SpeedRow } from "../settings/providers/codex-traits.ts";
import { useEffortChoices, useSpeedChoices } from "../settings/providers/TraitPickers.tsx";
import { isFast } from "./agent-pick.ts";

/** Changes one part of the agent. */
export type PickPart = (change: Partial<Agent>) => void | Promise<boolean>;

/** An item of the picker: a line of its own, lit under the pointer and the keys. */
export const ROW =
  "flex h-8 w-full items-center gap-1 rounded-control px-2 text-start text-body outline-none";

/** A choice of the picker. A name the person typed, as an account's, reads in its own direction. */
export interface PickChoice extends Choice {
  readonly typed?: boolean;
  readonly alias?: string | undefined;
  readonly unavailable?: boolean;
  /** The model Codex runs when nothing names one. */
  readonly own?: boolean;
}

interface WordsProps {
  readonly choice: PickChoice;
  readonly grow?: boolean;
}

/**
 * A choice's words on one line. Cut short, they are told whole, as the agent's name is. A name
 * from Codex or from the person is cut in its own direction, so in Arabic too it keeps its start.
 */
export function Words({ choice, grow = false }: WordsProps) {
  const { t } = useTranslation();
  const own = choice.fromCodex === true ? "ltr" : choice.typed === true ? "auto" : undefined;
  return (
    <span className={grow ? "flex min-w-0 flex-1" : "flex min-w-0"}>
      {own === undefined ? (
        <span title={choice.label} className="truncate">
          {choice.label}
        </span>
      ) : (
        <bdi
          dir={own}
          title={
            choice.alias
              ? t("composer.modelTitle", { model: choice.label, name: choice.alias })
              : choice.label
          }
          className="truncate"
        >
          {choice.label}
        </bdi>
      )}
    </span>
  );
}

/** A choice's quiet note shows until the choice is picked, when its mark takes the note's place. */
export function Note({
  choice,
  picked,
  room = "",
}: {
  readonly choice: PickChoice;
  readonly picked: boolean;
  /** Where the note stands in its row, and the widths at which it is only heard. */
  readonly room?: string;
}) {
  if (choice.note === undefined) return null;
  return (
    <span className={`${picked ? "sr-only" : "shrink-0 text-meta text-ink-muted"} ${room}`}>
      {choice.note}
    </span>
  );
}

/**
 * Up and Down move to the row before or after, and a letter to the next row whose name starts
 * with it, as T3 Code's `moveBetweenRows`. Enter and Space pick, as on any button.
 */
function moveBetweenRows(event: KeyboardEvent<HTMLElement>): void {
  const arrow = event.key === "ArrowDown" || event.key === "ArrowUp";
  if (!arrow && (!typesLetter(event) || event.nativeEvent.isComposing)) return;
  const rows = [...event.currentTarget.querySelectorAll<HTMLElement>("[role=radio]")];
  const index = rows.findIndex((row) => row === document.activeElement);
  const letter = event.key.toLowerCase();
  const next = arrow
    ? rows[Math.min(rows.length - 1, Math.max(0, index + (event.key === "ArrowDown" ? 1 : -1)))]
    : [...rows.slice(index + 1), ...rows.slice(0, index + 1)].find((row) =>
        row.querySelector("[title]")?.getAttribute("title")?.toLowerCase().startsWith(letter),
      );
  if (next === undefined) return;
  event.preventDefault();
  event.stopPropagation();
  next.focus();
  next.scrollIntoView({ block: "nearest" });
}

interface LevelProps {
  readonly checking: boolean;
  readonly choice: PickChoice;
  readonly picked: boolean;
  /** The column's one stop for Tab: the picked level, else the first when none is picked. */
  readonly tabStop: boolean;
  readonly onPick: () => void;
}

function Level({ choice, picked, tabStop, onPick, checking }: LevelProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={picked}
      tabIndex={tabStop ? 0 : -1}
      aria-disabled={checking}
      onClick={checking ? undefined : onPick}
      className={`${ROW} hover:bg-lit focus-visible:bg-lit aria-disabled:text-ink-muted`}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2">
        <Words choice={choice} />
        {picked ? <Icon icon={Check} /> : null}
      </span>
      {/* The narrowest picker has no room for it beside a level's name. */}
      <span className="shrink-0 leading-none @max-[22.5rem]:sr-only @max-[22.5rem]:m-0">
        <Note choice={choice} picked={picked} />
      </span>
    </button>
  );
}

interface LevelsProps {
  readonly checking: boolean;
  readonly row: EffortRow;
  readonly label: string;
  readonly onPick: PickPart;
}

function EffortLevels({ row, label, onPick, checking }: LevelsProps) {
  const choices = useEffortChoices(row);
  const shown = choices.some((choice) => choice.value === row.selected);
  return (
    <div role="radiogroup" aria-labelledby={label} onKeyDownCapture={moveBetweenRows}>
      {choices.map((choice, index) => (
        <Level
          checking={checking}
          key={choice.value}
          choice={choice}
          picked={choice.value === row.selected}
          tabStop={shown ? choice.value === row.selected : index === 0}
          onPick={() => void onPick({ effort: choice.value })}
        />
      ))}
    </div>
  );
}

interface EffortColumnProps {
  readonly checking?: boolean;
  readonly model: string | undefined;
  /** The picked model's levels, null when it offers none, and undefined when none were read. */
  readonly row: EffortRow | null | undefined;
  readonly onPick: PickPart;
}

/**
 * The reasoning levels of the picked model, in a column beside the models. Until the catalog
 * tells the model's levels there is no column, so no heading stands over nothing.
 */
export function EffortColumn({ row, onPick, model, checking = false }: EffortColumnProps) {
  const { t } = useTranslation();
  const label = useId();
  if (row === undefined) return null;
  return (
    <div
      data-part="agent-efforts"
      className="flex min-h-0 w-28 @min-[22.5rem]:w-32 @md:w-36 shrink-0 flex-col border-s border-line p-1"
    >
      <div className="mx-2 mb-1 flex h-9 shrink-0 flex-col justify-center border-b border-line text-small leading-tight text-ink-muted">
        <p id={label} className="shrink-0 leading-4!">
          {t("composer.reasoning")}
        </p>
        <bdi
          dir="ltr"
          title={model}
          className="shrink-0 truncate text-start text-meta leading-4! rtl:text-end"
        >
          {model}
        </bdi>
      </div>
      <div className="min-h-0 overflow-y-auto">
        {row === null ? (
          <p className="flex min-h-8 items-center px-2 py-1 text-small text-ink-muted">
            {t("composer.noEffort")}
          </p>
        ) : (
          <EffortLevels row={row} label={label} onPick={onPick} checking={checking} />
        )}
      </div>
    </div>
  );
}

/**
 * Keeps Tab in the picker, as a list keeps it in its search box, since the page behind is inert.
 * Base UI traps it only in a popover with a close button, and T3 Code's picker has none. A level
 * the arrows moved to is no stop, and a click on a heading focuses the picker itself, so the keys
 * wrap when no stop lies beyond the focus.
 */
export function wrapTab(event: KeyboardEvent<HTMLElement>): void {
  const { target } = event;
  if (event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey) return;
  if (!(target instanceof Node)) return;
  const stops = [
    ...event.currentTarget.querySelectorAll<HTMLElement>("input, button, [tabindex]"),
  ].filter(
    (stop) => stop.tabIndex >= 0 && !stop.matches(":disabled") && stop.getClientRects().length > 0,
  );
  // A stop inside the focused part, as each is inside the picker, comes after it.
  const after = (stop: HTMLElement) =>
    (target.compareDocumentPosition(stop) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  const beyond = event.shiftKey
    ? stops.filter((stop) => stop !== target && !after(stop))
    : stops.filter(after);
  if (beyond.length > 0) return;
  event.preventDefault();
  (event.shiftKey ? stops.at(-1) : stops[0])?.focus();
}

const SEGMENT = `flex h-6 min-w-0 items-center gap-1 rounded-chip px-2 text-start text-small text-ink-muted outline-none hover:text-ink focus-visible:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link aria-checked:bg-lit aria-checked:text-ink aria-checked:ring-1 aria-checked:ring-link`;

/**
 * Standard and the speeds the picked model offers, side by side in the picker's foot. They keep one
 * line, where a long name of Codex's is cut and ApplyCalm's own words stand whole.
 */
export function SpeedSegments({
  row,
  onPick,
}: {
  readonly row: SpeedRow;
  readonly onPick: PickPart;
}) {
  const { t } = useTranslation();
  const choices = useSpeedChoices(row);
  return (
    <div
      role="radiogroup"
      data-part="agent-speed"
      aria-label={t("composer.speed")}
      className="flex w-fit max-w-full gap-1"
    >
      {choices.map((choice) => (
        <button
          key={choice.value}
          type="button"
          role="radio"
          aria-checked={choice.value === row.selected}
          onClick={() => void onPick({ serviceTier: choice.value })}
          className={`${SEGMENT} ${choice.fromCodex ? "" : "shrink-0"}`}
        >
          {isFast(choice.value) ? <Icon icon={Zap} /> : null}
          <Words choice={choice} />
        </button>
      ))}
    </div>
  );
}
