import type { FormEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AppFrame, type Destination, destinationName } from "../frame/AppFrame.tsx";
import { useFrameData } from "../frame/frame-data.ts";
import { year, yearTyped } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { PageHeader, TextField } from "@applycalm/ui";
import type { SettingsState } from "../use-settings.ts";

interface FormPageProps {
  readonly route: string;
  /** The page the form belongs to, which the header names above its title. */
  readonly current: Destination;
  readonly state: SettingsState;
  readonly title: string;
  readonly onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  /** The form's fields, then its Save. */
  readonly children: ReactNode;
}

/** The page of a form: its title under the page it belongs to, and its fields. */
export function FormPage({ route, current, state, title, onSubmit, children }: FormPageProps) {
  const { t } = useTranslation();
  const { base } = useFrameData();
  return (
    <AppFrame screen={route} current={current} state={state}>
      <form noValidate className="flex min-w-0 flex-1 flex-col" onSubmit={onSubmit}>
        <PageHeader
          title={title}
          parent={{ name: destinationName(t, current), href: `${base}${current}` }}
        />
        <div className="min-h-0 flex-1 page-scroll overflow-y-auto">
          <div data-held className="mx-auto flex max-w-2xl flex-col gap-5 px-6 py-6">
            {children}
          </div>
        </div>
      </form>
    </AppFrame>
  );
}

interface YearFieldsProps {
  readonly from: number | undefined;
  readonly to: number | undefined;
  readonly fromError: string | undefined;
  readonly toError: string | undefined;
  /** Whether no last year goes, as for a job the person still has. */
  readonly toOff?: boolean;
}

/** The From and To years of a job or a study, side by side, each with its hint. */
export function YearFields({ from, to, fromError, toError, toOff = false }: YearFieldsProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const hint = t("job.yearHint", { example: year(2022, locale) });
  const shown = (value: number | undefined) =>
    value === undefined ? "" : yearTyped(value, locale);
  return (
    <div className="grid max-w-md grid-cols-2 gap-x-4">
      <TextField
        name="from"
        label={t("job.from")}
        defaultValue={shown(from)}
        description={hint}
        error={fromError}
      />
      <TextField
        name="to"
        label={t("job.to")}
        defaultValue={shown(to)}
        description={hint}
        error={toOff ? undefined : toError}
        disabled={toOff}
      />
    </div>
  );
}
