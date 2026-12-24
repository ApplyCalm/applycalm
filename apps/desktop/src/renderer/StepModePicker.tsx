// Whether the agent waits for a yes before each step in the page, laid out as T3 Code's runtime
// mode picker (ComposerFooterControls.tsx): in the message box for one application, and in Settings
// for those with no pick of their own.
import type { StepMode } from "@applycalm/core/step-mode";
import { Icon, SearchPicker } from "@applycalm/ui";
import { ChevronDown, ChevronUp, Shield, ShieldQuestionMark } from "lucide-react";
import { useTranslation } from "react-i18next";
import { pickerWords } from "./picker-words.ts";

interface StepModePickerProps {
  readonly mode: StepMode;
  readonly onPick: (mode: StepMode) => void;
  readonly place: "box" | "settings";
}

const ICONS = { ask: ShieldQuestionMark, fill: Shield } as const;

const PLACES = {
  box: {
    trigger:
      "inline-flex h-8 shrink-0 items-center gap-1 rounded-control px-2 text-small text-ink-muted hover:bg-lit hover:text-ink data-popup-open:bg-lit",
    // In the narrowest pane the icon stands alone, so the agent's name keeps room to be read. The
    // hover text names the mode.
    name: "hidden @min-[16rem]/tools:inline",
    arrow: ChevronUp,
    arrowClass: "hidden @min-[24rem]/tools:block",
    // From the box's start edge it stays in the pane, clear of the browser's page, which lies
    // over what the app draws.
    popup: "w-72",
    over: "form",
    side: "top",
    align: "start",
  },
  settings: {
    trigger:
      "inline-flex h-9 w-80 max-w-full items-center gap-2 rounded-control border border-line-strong bg-surface px-3 text-body text-ink hover:bg-lit",
    name: "min-w-0 flex-1 truncate text-start",
    arrow: ChevronDown,
    arrowClass: "text-ink-muted",
    popup: "w-80",
    over: undefined,
    side: "bottom",
    align: "end",
  },
} as const;

export function StepModePicker({ mode, onPick, place }: StepModePickerProps) {
  const { t } = useTranslation();
  const names = { ask: t("stepMode.ask"), fill: t("stepMode.fill") };
  const notes = { ask: t("stepMode.askNote"), fill: t("stepMode.fillNote") };
  const short = { ask: t("stepMode.askShort"), fill: t("stepMode.fillShort") };
  const look = PLACES[place];
  const label = t("stepMode.label", { mode: names[mode] });
  const choiceOf = (value: StepMode) => ({
    value,
    label: names[value],
    description: notes[value],
    mark: <Icon icon={ICONS[value]} className="mt-2 self-start text-ink-muted" />,
  });
  return (
    <SearchPicker
      part="step-mode"
      label={label}
      hint={t("stepMode.hint", { label, note: notes[mode] })}
      triggerClass={look.trigger}
      trigger={
        <>
          <Icon icon={ICONS[mode]} />
          <span className={look.name}>{place === "box" ? short[mode] : names[mode]}</span>
          <Icon icon={look.arrow} className={look.arrowClass} />
        </>
      }
      groups={[
        {
          label: t("stepMode.title"),
          choices: [choiceOf("ask"), choiceOf("fill")],
          selected: mode,
          onPick: (value) => onPick(value === "ask" ? "ask" : "fill"),
        },
      ]}
      words={pickerWords(t)}
      side={look.side}
      align={look.align}
      over={look.over}
      popupClass={look.popup}
      foot={place === "box" ? t("stepMode.applies") : undefined}
    />
  );
}
