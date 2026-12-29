import { useTranslation } from "react-i18next";
import { isolated, year, yearTyped } from "../format.ts";
import { useLocale } from "../i18n.ts";
import type { Certification, Marked } from "../../shared/profile.ts";
import type { CertificationInput } from "@applycalm/core/profile-inputs";
import { TextField } from "@applycalm/ui";
import type { SettingsState } from "../use-settings.ts";
import { readCertification } from "@applycalm/core/profile-forms";
import { FormPage } from "./FormPage.tsx";
import { Removal, type Removing } from "./Removal.tsx";
import { type Save, SaveRow, useProblemText } from "./use-submit.tsx";
import { type Opened, useRowForm } from "./use-row-form.tsx";

interface CertificationFormProps {
  readonly route: string;
  readonly state: SettingsState;
  readonly opened: Opened;
  /** The certification to edit, or undefined for a new one. */
  readonly certification?: Certification;
  readonly save: Save<Marked<CertificationInput>>;
  readonly removing?: Removing;
}

/** A certification, new or open to edit, with the one year a CV prints for it. */
export function CertificationForm({
  route,
  state,
  opened,
  certification,
  save,
  removing,
}: CertificationFormProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { problems, failed, onSubmit, clash } = useRowForm(
    (get) => readCertification(get, certification?.id ?? null),
    save,
    opened,
  );
  const problem = useProblemText();
  const given = certification?.year;
  const remove =
    certification === undefined || removing === undefined ? null : (
      <Removal
        removing={removing}
        id={certification.id}
        label={t("certification.remove")}
        title={t("remove.title", { name: isolated(removing.called.name) })}
      />
    );
  return (
    <FormPage
      route={route}
      current="profile"
      state={state}
      title={certification === undefined ? t("certification.new") : t("certification.edit")}
      onSubmit={onSubmit}
    >
      <TextField
        name="name"
        label={t("certification.name")}
        defaultValue={certification?.name ?? ""}
        error={problem(problems.name)}
      />
      <TextField
        name="issuer"
        label={t("certification.issuer")}
        defaultValue={certification?.issuer ?? ""}
        error={problem(problems.issuer)}
      />
      <div className="grid max-w-md grid-cols-2 gap-x-4">
        <TextField
          name="year"
          label={t("certification.year")}
          defaultValue={given === undefined ? "" : yearTyped(given, locale)}
          description={t("job.yearHint", { example: year(2022, locale) })}
          error={problem(problems.year)}
        />
      </div>
      {clash}
      <SaveRow label={t("certification.save")} failed={failed} remove={remove} />
    </FormPage>
  );
}
