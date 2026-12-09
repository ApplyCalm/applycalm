// The agent picker's reasoning column and its speed, laid out as T3 Code's model picker lays out
// its effort column and its footer (ComposerModelEffort.tsx).
import { Menu } from "@base-ui/react/menu";
import { Check, Zap } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Icon } from "@applycalm/ui";
import type { Agent } from "../../shared/job.ts";
import { type Choice, ITEM_CLASS } from "../settings/providers/CodexControls.tsx";
import type { EffortRow, SpeedRow } from "../settings/providers/codex-traits.ts";
import { useEffortChoices, useSpeedChoices } from "../settings/providers/TraitPickers.tsx";
import { isFast } from "./agent-pick.ts";

/** Changes one part of the agent. */
export type PickPart = (change: Partial<Agent>) => void;

/** A group's heading, as tall as an item, so the items of both columns stand on shared lines. */
export const HEADING = "flex h-8 items-center px-2 text-small text-ink-muted";

const picked =
  (onPick: (value: string) => void) =>
  (value: unknown): void => {
    if (typeof value === "string") onPick(value);
  };

/** A choice of the picker. A name the person typed, as an account's, reads in its own direction. */
export interface PickChoice extends Choice {
  readonly typed?: boolean;
}

interface WordsProps {
  readonly choice: PickChoice;
  readonly grow?: boolean;
}

/**
 * A choice's words on one line. Cut short, they are told whole, as the agent's name is. A name
 * from Codex or from the person is cut in its own direction, so in Arabic too it keeps its start.
 */
function Words({ choice, grow = false }: WordsProps) {
  const own = choice.fromCodex === true ? "ltr" : choice.typed === true ? "auto" : undefined;
  return (
    <span className={grow ? "flex min-w-0 flex-1" : "flex min-w-0"}>
      {own === undefined ? (
        <span title={choice.label} className="truncate">
          {choice.label}
        </span>
      ) : (
        <bdi dir={own} title={choice.label} className="truncate">
          {choice.label}
        </bdi>
      )}
    </span>
  );
}

/** A choice's quiet note shows until the choice is picked, when its mark takes the note's place. */
export function PickItem({
  choice,
  selected,
}: {
  readonly choice: PickChoice;
  readonly selected: boolean;
}) {
  return (
    <Menu.RadioItem value={choice.value} closeOnClick={false} className={ITEM_CLASS}>
      <Words grow choice={choice} />
      {choice.note === undefined ? null : (
        <span className={selected ? "sr-only" : "text-small text-ink-muted"}>{choice.note}</span>
      )}
      <Menu.RadioItemIndicator>
        <Icon icon={Check} />
      </Menu.RadioItemIndicator>
    </Menu.RadioItem>
  );
}

/** Words in a list's place. An item of the menu, so the keys reach it and a reader hears it. */
export const StatusItem = ({ words }: { readonly words: string }) => (
  <Menu.Item disabled className={`${ITEM_CLASS} text-small text-ink-muted`}>
    {words}
  </Menu.Item>
);

function EffortLevels({ row, onPick }: { readonly row: EffortRow; readonly onPick: PickPart }) {
  const choices = useEffortChoices(row);
  return (
    <Menu.RadioGroup value={row.selected} onValueChange={picked((effort) => onPick({ effort }))}>
      {choices.map((choice) => (
        <PickItem key={choice.value} choice={choice} selected={choice.value === row.selected} />
      ))}
    </Menu.RadioGroup>
  );
}

interface EffortColumnProps {
  /** The picked model's levels, null when it offers none, and undefined when none were read. */
  readonly row: EffortRow | null | undefined;
  readonly onPick: PickPart;
}

/**
 * The reasoning levels of the picked model, in a column beside the models. Until the catalog
 * tells the model's levels there is no column, so no heading stands over nothing.
 */
export function EffortColumn({ row, onPick }: EffortColumnProps) {
  const { t } = useTranslation();
  if (row === undefined) return null;
  return (
    <Menu.Group
      data-part="agent-efforts"
      className="min-h-0 w-36 shrink-0 overflow-y-auto border-s border-line p-1"
    >
      <Menu.GroupLabel className={HEADING}>{t("composer.reasoning")}</Menu.GroupLabel>
      {row === null ? (
        <StatusItem words={t("composer.noEffort")} />
      ) : (
        <EffortLevels row={row} onPick={onPick} />
      )}
    </Menu.Group>
  );
}

const SEGMENT =
  "flex h-6 max-w-full min-w-0 cursor-default items-center gap-1 rounded-chip px-2 text-small text-ink-muted outline-none data-highlighted:text-ink data-checked:bg-accent-soft data-checked:text-accent-ink";

/**
 * Standard and the speeds the picked model offers, side by side in the picker's foot. They are
 * items of the menu, not the shared choice group, so the menu's keys reach them.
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
    <Menu.RadioGroup
      data-part="agent-speed"
      aria-label={t("composer.speed")}
      value={row.selected}
      onValueChange={picked((serviceTier) => onPick({ serviceTier }))}
      className="flex w-fit max-w-full flex-wrap gap-1"
    >
      {choices.map((choice) => (
        <Menu.RadioItem
          key={choice.value}
          value={choice.value}
          closeOnClick={false}
          className={SEGMENT}
        >
          {isFast(choice.value) ? <Icon icon={Zap} /> : null}
          <Words choice={choice} />
        </Menu.RadioItem>
      ))}
    </Menu.RadioGroup>
  );
}
