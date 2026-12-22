// A pick of any language by its name, as the fit card's and a CV's form have it (ARCHITECTURE §12.5).
import { ChevronDown } from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Icon, SearchPicker } from "@applycalm/ui";
import { LANGUAGES } from "../shared/languages.ts";
import { useLanguage } from "./i18n.ts";
import { languageChoices, nameOfLanguage } from "./language-names.ts";
import { pickerWords } from "./picker-words.ts";

interface LanguageSelectProps {
  readonly part: string;
  readonly label: string;
  /** The languages listed first, before those of the app's own screens. */
  readonly first: readonly string[];
  readonly chosen: string;
  readonly choose: (language: string) => void;
  /** Quiet words after one of the names, such as that the posting is in it. */
  readonly noteOf?: (code: string) => string | undefined;
}

export function LanguageSelect(props: LanguageSelectProps) {
  const { part, label, first, chosen, choose, noteOf } = props;
  const { t } = useTranslation();
  const language = useLanguage();
  const choices = useMemo(
    () => languageChoices([...first, ...LANGUAGES], language),
    [first, language],
  );
  const name = nameOfLanguage(chosen, language);
  return (
    <SearchPicker
      part={part}
      label={`${label}: ${name}`}
      triggerClass="inline-flex h-9 w-64 max-w-full items-center justify-between gap-2 rounded-control border border-line-strong bg-surface px-3 text-body text-ink hover:bg-sunken"
      trigger={
        <>
          <span className="truncate">{name}</span>
          <Icon icon={ChevronDown} className="text-ink-muted" />
        </>
      }
      groups={[
        {
          choices: choices.map((choice) => ({
            value: choice.code,
            label: choice.name,
            note: noteOf?.(choice.code),
          })),
          selected: chosen,
          onPick: choose,
        },
      ]}
      words={pickerWords(t)}
      side="bottom"
      align="start"
      popupClass="w-64"
    />
  );
}
