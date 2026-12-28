import { useTranslation } from "react-i18next";
import { wordOf } from "../../workspace/live-agent.ts";
import type { Choice } from "./CodexControls.tsx";
import type { EffortRow, SpeedRow } from "./codex-traits.ts";

/** The efforts T3 Code names. Codex may list one this misses, which shows by Codex's own id. */
export function useEffortWords(): Readonly<Partial<Record<string, string>>> {
  const { t } = useTranslation();
  return {
    off: t("settings.providers.effort.none"),
    none: t("settings.providers.effort.none"),
    minimal: t("settings.providers.effort.minimal"),
    low: t("settings.providers.effort.low"),
    medium: t("settings.providers.effort.medium"),
    high: t("settings.providers.effort.high"),
    xhigh: t("settings.providers.effort.xhigh"),
    max: t("settings.providers.effort.max"),
    persistent: t("settings.providers.effort.persistent"),
  };
}

/** Codex's speeds by id. `fast` is the older name of the Fast tier. Others show Codex's name. */
export function useSpeedWords(): Readonly<Partial<Record<string, string>>> {
  const { t } = useTranslation();
  return {
    default: t("settings.providers.speed.standard"),
    priority: t("settings.providers.speed.fast"),
    fast: t("settings.providers.speed.fast"),
  };
}

const named = (label: string | undefined, fromCodex: string) =>
  label === undefined ? { label: fromCodex, fromCodex: true } : { label };

/** The efforts the model offers, its own default marked. */
export function useEffortChoices(row: EffortRow): readonly Choice[] {
  const { t } = useTranslation();
  const words = useEffortWords();
  return row.efforts.map((effort): Choice => ({
    value: effort,
    ...(row.ownLevel && effort === ""
      ? { label: t("settings.providers.effortToolDefault") }
      : named(wordOf(words, effort), effort)),
    ...(effort === row.modelDefault ? { note: t("settings.providers.effortDefault") } : {}),
  }));
}

/** Standard, then the speeds the model offers. */
export function useSpeedChoices(row: SpeedRow): readonly Choice[] {
  const words = useSpeedWords();
  return row.speeds.map((speed): Choice => ({
    value: speed.id,
    ...named(wordOf(words, speed.id), speed.name),
  }));
}
