import { ChevronDown } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Icon, SearchPicker } from "@applycalm/ui";
import { pickerWords } from "../../picker-words.ts";

/** One item of a picker. A name Codex gives, such as a model's, reads left to right. */
export interface Choice {
  readonly value: string;
  readonly label: string;
  readonly fromCodex?: boolean;
  /** Quiet words after the name, such as the model's own default. */
  readonly note?: string;
}

const ChoiceWords = ({ choice }: { readonly choice: Choice }) =>
  choice.fromCodex === true ? <bdi dir="ltr">{choice.label}</bdi> : <>{choice.label}</>;

interface ChoicePickerProps {
  readonly part: string;
  /** The name of the row it sits in. */
  readonly label: string;
  readonly choices: readonly Choice[];
  readonly selected: string | null;
  /** The trigger's words when they are not the selected item's name. */
  readonly shown?: Choice;
  readonly onPick: (value: string) => void;
  /** Off while a sign-in or an install runs, which a new choice would start over. */
  readonly disabled: boolean;
  readonly keepFocus?: boolean;
}

/**
 * One of Codex's settings for ApplyCalm's runs, as a picker with a search box, named as its row
 * is. One width in both languages keeps the pickers of the rows on one line, mirrored.
 */
export function ChoicePicker({
  part,
  label,
  choices,
  selected,
  shown,
  onPick,
  disabled,
  keepFocus,
}: ChoicePickerProps) {
  const { t } = useTranslation();
  const current = shown ?? choices.find((choice) => choice.value === selected);
  const listed = choices.map((choice) => ({
    value: choice.value,
    label: choice.label,
    ltr: choice.fromCodex,
    note: choice.note,
  }));
  return (
    <SearchPicker
      part={part}
      label={label}
      triggerClass="inline-flex h-9 w-64 max-w-full items-center justify-between gap-2 rounded-control border border-line-strong bg-surface px-3 text-body text-ink hover:bg-lit disabled:bg-sunken disabled:text-ink-muted aria-disabled:bg-sunken aria-disabled:text-ink-muted"
      trigger={
        <>
          <span className="truncate">
            {current === undefined ? null : <ChoiceWords choice={current} />}
          </span>
          <Icon icon={ChevronDown} className="text-ink-muted" />
        </>
      }
      disabled={disabled && !keepFocus}
      readOnly={disabled && keepFocus}
      groups={[{ choices: listed, selected, onPick }]}
      words={pickerWords(t)}
      side="bottom"
      align="end"
      popupClass="min-w-56"
    />
  );
}
