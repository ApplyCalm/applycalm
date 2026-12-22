// The language the application goes out in, on the fit card (ARCHITECTURE §12.5): the posting's at
// first, which the person confirms with Tailor and fill or changes to any other.
import { ChevronDown, Languages } from "lucide-react";
import { useId, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Icon, SearchPicker } from "@applycalm/ui";
import { LANGUAGES } from "../../shared/languages.ts";
import { useLanguage } from "../i18n.ts";
import { languageChoices, nameOfLanguage } from "../language-names.ts";
import { pickerWords } from "../picker-words.ts";

interface PickProps {
  /** The heading's look, which the card's other parts share. */
  readonly heading: string;
  /** The language the agent recorded with the job. */
  readonly posting: string;
  /** The languages of the person's CVs, listed after the posting's. */
  readonly known: readonly string[];
  readonly chosen: string;
  readonly choose: (language: string) => void;
}

/** The pick of the application's language, with what it changes. */
export function LanguagePick({ heading, posting, known, chosen, choose }: PickProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const help = useId();
  const choices = useMemo(
    () => languageChoices([posting, ...known, ...LANGUAGES], language),
    [posting, known, language],
  );
  return (
    <>
      <h3 className={`mt-3 ${heading}`}>{t("fit.language")}</h3>
      <div role="group" aria-label={t("fit.language")} aria-describedby={help} className="mt-1">
        <SearchPicker
          part="application-language"
          label={`${t("fit.language")}: ${nameOfLanguage(chosen, language)}`}
          triggerClass="inline-flex h-9 w-64 max-w-full items-center justify-between gap-2 rounded-control border border-line-strong bg-surface px-3 text-body text-ink hover:bg-sunken"
          trigger={
            <>
              <span className="truncate">{nameOfLanguage(chosen, language)}</span>
              <Icon icon={ChevronDown} className="text-ink-muted" />
            </>
          }
          groups={[
            {
              choices: choices.map(({ code, name }) => ({
                value: code,
                label: name,
                note: code === posting ? t("fit.postingLanguage") : undefined,
              })),
              selected: chosen,
              onPick: choose,
            },
          ]}
          words={pickerWords(t)}
          side="bottom"
          align="start"
          popupClass="mt-1 w-64"
        />
      </div>
      <p id={help} className="mt-1 text-small text-pretty text-ink-muted">
        {t("fit.languageHelp")}
      </p>
    </>
  );
}

/** The language the person chose for the application, once the card is settled. */
export function ChosenLanguage({ code }: { readonly code: string }) {
  const { t } = useTranslation();
  const language = useLanguage();
  return (
    <p className="mt-1 flex items-center gap-2 text-body">
      <Icon icon={Languages} className="text-ink-muted" />
      <span className="text-small text-ink-muted">{t("fit.language")}</span>
      <span data-language={code} className="font-medium">
        {nameOfLanguage(code, language)}
      </span>
    </p>
  );
}
