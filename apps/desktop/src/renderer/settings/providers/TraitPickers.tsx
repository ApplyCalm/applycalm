import { useTranslation } from "react-i18next";
import { type Choice, ChoicePicker } from "./CodexControls.tsx";
import type { EffortRow, SpeedRow } from "./codex-traits.ts";

/** The efforts T3 Code names. Codex may list one this misses, which shows by Codex's own id. */
function useEffortWords(): Readonly<Partial<Record<string, string>>> {
  const { t } = useTranslation();
  return {
    none: t("settings.providers.effort.none"),
    minimal: t("settings.providers.effort.minimal"),
    low: t("settings.providers.effort.low"),
    medium: t("settings.providers.effort.medium"),
    high: t("settings.providers.effort.high"),
    xhigh: t("settings.providers.effort.xhigh"),
    max: t("settings.providers.effort.max"),
  };
}

/** Codex's speeds by id. `fast` is the older name of the Fast tier. Others show Codex's name. */
function useSpeedWords(): Readonly<Partial<Record<string, string>>> {
  const { t } = useTranslation();
  return {
    default: t("settings.providers.speed.standard"),
    priority: t("settings.providers.speed.fast"),
    fast: t("settings.providers.speed.fast"),
  };
}

const named = (label: string | undefined, fromCodex: string) =>
  label === undefined ? { label: fromCodex, fromCodex: true } : { label };

interface PickerProps<Row> {
  readonly row: Row;
  readonly onPick: (value: string) => void;
  readonly disabled: boolean;
}

/** How long the model thinks before it acts, from the efforts it offers. */
export function EffortPicker({ row, onPick, disabled }: PickerProps<EffortRow>) {
  const { t } = useTranslation();
  const words = useEffortWords();
  const choices = row.efforts.map((effort): Choice => ({
    value: effort,
    ...named(words[effort], effort),
    ...(effort === row.modelDefault ? { note: t("settings.providers.effortDefault") } : {}),
  }));
  return (
    <ChoicePicker
      part="codex-effort-picker"
      choices={choices}
      selected={row.selected}
      onPick={onPick}
      disabled={disabled}
    />
  );
}

/** Standard, or a faster speed the model offers. */
export function SpeedPicker({ row, onPick, disabled }: PickerProps<SpeedRow>) {
  const words = useSpeedWords();
  const choices = row.speeds.map((speed): Choice => ({
    value: speed.id,
    ...named(words[speed.id], speed.name),
  }));
  return (
    <ChoicePicker
      part="codex-speed-picker"
      choices={choices}
      selected={row.selected}
      onPick={onPick}
      disabled={disabled}
    />
  );
}
