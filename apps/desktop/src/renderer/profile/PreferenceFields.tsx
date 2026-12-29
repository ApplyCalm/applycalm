// The fields of what the person looks for: the work, where, and for how much (PRD, Journey A
// step 4). A form holds them and reads them with `readPreferences`, as My profile's does.
import type { Preferences } from "@applycalm/core/preferences";
import { CheckboxField, ChoiceGroup, Icon, SearchPicker, TextField } from "@applycalm/ui";
import { ChevronDown } from "lucide-react";
import { type ReactNode, useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { count } from "../format.ts";
import { useLanguage, useLocale } from "../i18n.ts";
import { pickerWords } from "../picker-words.ts";
import { currencyChoices, currencyName } from "./currencies.ts";
import type { Problem } from "@applycalm/core/profile-forms";
import type { PreferenceField } from "@applycalm/core/preference-form";
import { type Amount, salaryProblems } from "./salary-problems.ts";
import { useProblemText } from "./use-submit.tsx";

interface FieldsProps {
  /** What the person gave before, or undefined for the first time. */
  readonly preferences: Preferences | undefined;
  readonly problems: Partial<Record<PreferenceField, Problem>>;
}

interface CurrencyProps {
  readonly before: string;
  /** Said until a currency is chosen. */
  readonly error: string | undefined;
  /** The control at the picker's side, level with it whether or not an error shows below. */
  readonly children: ReactNode;
}

/** The salary's currency, in a list with a search box. */
function Currency({ before, error: missing, children }: CurrencyProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const [currency, setCurrency] = useState(before);
  const choices = useMemo(() => currencyChoices(language), [language]);
  const problem = useId();
  const error = currency === "" ? missing : undefined;
  const shown = currency === "" ? t("preferences.noCurrency") : currencyName(currency, language);
  return (
    <div className="col-span-2 flex flex-col gap-1">
      <div className="grid grid-cols-2 items-end gap-x-4">
        <div
          role="group"
          aria-label={t("preferences.currency")}
          aria-describedby={error === undefined ? undefined : problem}
          className="flex min-w-0 flex-col gap-1"
        >
          <span className="text-small font-medium">{t("preferences.currency")}</span>
          <input type="hidden" name="currency" value={currency} />
          <SearchPicker
            part="currency"
            invalid={error !== undefined}
            label={`${t("preferences.currency")}: ${shown}`}
            triggerClass={`inline-flex h-9 w-full items-center justify-between gap-2 rounded-control border bg-surface px-3 text-body hover:bg-lit ${error === undefined ? "border-line-strong" : "border-danger"}`}
            trigger={
              <>
                <span className={`truncate ${currency === "" ? "text-ink-muted" : "text-ink"}`}>
                  {shown}
                </span>
                <Icon icon={ChevronDown} className="text-ink-muted" />
              </>
            }
            groups={[{ choices, selected: currency, onPick: setCurrency }]}
            words={pickerWords(t)}
            side="bottom"
            align="start"
            popupClass="w-(--anchor-width)"
          />
        </div>
        {children}
      </div>
      {error === undefined ? null : (
        <p id={problem} className="text-small text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** The salary range, with its currency and the time it is for. */
function SalaryFields({ preferences, problems }: FieldsProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const problem = useProblemText();
  const salary = preferences?.salary;
  const [per, setPer] = useState(salary?.per ?? "year");
  const amount = (value: number | undefined) => (value === undefined ? "" : count(value, locale));
  const [amounts, setAmounts] = useState({
    salaryLow: amount(salary?.low),
    salaryHigh: amount(salary?.high),
  });
  const [since, setSince] = useState({ problems, changed: new Set<Amount>() });
  const changedIn = (now: typeof since) =>
    now.problems === problems ? now.changed : new Set<Amount>();
  const still = salaryProblems(problems, { amounts, changed: changedIn(since) });
  const change = (field: Amount) => (value: string) => {
    setAmounts((now) => ({ ...now, [field]: value }));
    setSince((now) => ({ problems, changed: new Set([...changedIn(now), field]) }));
  };
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="text-body font-medium">{t("preferences.salary")}</legend>
      <p className="text-small text-ink-muted">{t("preferences.salaryHint")}</p>
      <div className="grid grid-cols-2 gap-x-4 gap-y-5">
        <TextField
          name="salaryLow"
          label={t("preferences.low")}
          defaultValue={amount(salary?.low)}
          error={problem(still.salaryLow)}
          onChange={change("salaryLow")}
        />
        <TextField
          name="salaryHigh"
          label={t("preferences.high")}
          defaultValue={amount(salary?.high)}
          error={problem(still.salaryHigh)}
          onChange={change("salaryHigh")}
        />
        <Currency before={salary?.currency ?? ""} error={problem(still.currency)}>
          <div className="flex flex-col gap-1">
            <span aria-hidden="true" className="text-small font-medium">
              {t("preferences.per")}
            </span>
            <input type="hidden" name="salaryPer" value={per} />
            <ChoiceGroup
              label={t("preferences.per")}
              hideLabel
              choices={[
                { value: "year", label: t("preferences.year") },
                { value: "month", label: t("preferences.month") },
              ]}
              value={per}
              onChange={setPer}
            />
          </div>
        </Currency>
      </div>
    </fieldset>
  );
}

/** Every field of the preferences, each of them optional. */
export function PreferenceFields({ preferences, problems }: FieldsProps) {
  const { t } = useTranslation();
  const problem = useProblemText();
  return (
    <>
      <TextField
        name="roles"
        label={t("preferences.roles")}
        defaultValue={preferences?.roles.join("\n") ?? ""}
        description={t("preferences.rolesHint")}
        error={problem(problems.roles)}
        multiline
        rows={3}
      />
      <TextField
        name="places"
        label={t("preferences.places")}
        defaultValue={preferences?.places.join("\n") ?? ""}
        description={t("preferences.placesHint")}
        error={problem(problems.places)}
        multiline
        rows={3}
      />
      <CheckboxField
        name="remote"
        label={t("preferences.remote")}
        defaultChecked={preferences?.remote ?? false}
      />
      <SalaryFields preferences={preferences} problems={problems} />
    </>
  );
}
