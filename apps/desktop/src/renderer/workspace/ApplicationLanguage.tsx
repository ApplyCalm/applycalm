// The language the application goes out in, on the fit card (ARCHITECTURE §12.5): the posting's at
// first, which the person confirms with Tailor and fill or changes to any other.
import { Languages } from "lucide-react";
import { useId, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@applycalm/ui";
import { useLanguage } from "../i18n.ts";
import { LanguageSelect } from "../LanguageSelect.tsx";
import { nameOfLanguage } from "../language-names.ts";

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
  const help = useId();
  const first = useMemo(() => [posting, ...known], [posting, known]);
  return (
    <>
      <h3 className={`mt-3 ${heading}`}>{t("fit.language")}</h3>
      <div role="group" aria-label={t("fit.language")} aria-describedby={help} className="mt-1">
        <LanguageSelect
          part="application-language"
          label={t("fit.language")}
          first={first}
          chosen={chosen}
          choose={choose}
          noteOf={(code) => (code === posting ? t("fit.postingLanguage") : undefined)}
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
