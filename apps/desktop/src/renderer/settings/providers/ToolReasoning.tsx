import { useTranslation } from "react-i18next";
import { wordOf } from "../../workspace/live-agent.ts";
import { ChoicePicker } from "./CodexControls.tsx";
import { type EffortRow, lostLevel, offersLevel, toolEffortRow } from "./codex-traits.ts";
import { SettingsRow } from "./SettingsRow.tsx";
import { useEffortChoices, useEffortWords } from "./TraitPickers.tsx";

interface ToolReasoningProps {
  readonly part: string;
  /** The levels the tool says the model takes, or undefined when it did not say. */
  readonly efforts: readonly string[] | undefined;
  readonly effort: string | undefined;
  /** Takes the level the person picked, or undefined for the tool's own. */
  readonly onPick: ((effort: string | undefined) => void) | undefined;
}

/** The reasoning level of a provider's model, or nothing when the model has none to pick. */
export function ToolReasoning(props: ToolReasoningProps) {
  const row = toolEffortRow(props.efforts, props.effort);
  return row ? <LevelRow {...props} row={row} /> : null;
}

type LevelRowProps = ToolReasoningProps & { readonly row: EffortRow };

function LevelRow({ row, part, efforts, effort, onPick }: LevelRowProps) {
  const { t } = useTranslation();
  const choices = useEffortChoices(row);
  const words = useEffortWords();
  // The list cannot hold a level it does not name, so the button shows the saved one itself.
  const unlisted =
    effort && !offersLevel(efforts, effort)
      ? { value: effort, label: wordOf(words, effort) ?? effort }
      : undefined;
  const title = t("settings.providers.reasoningRow");
  return (
    <SettingsRow
      title={title}
      description={
        lostLevel(efforts, effort)
          ? t("settings.providers.effortRetired")
          : t("settings.providers.reasoningHelp")
      }
      control={
        <ChoicePicker
          part={part}
          keepFocus
          label={title}
          choices={choices}
          selected={row.selected}
          {...(unlisted ? { shown: unlisted } : {})}
          onPick={(value) => onPick?.(efforts?.find((level) => level === value))}
          disabled={!onPick}
        />
      }
    />
  );
}
