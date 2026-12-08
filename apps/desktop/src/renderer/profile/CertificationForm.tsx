import { useTranslation } from "react-i18next";
import { isolated, year } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import type { Certification, CertificationInput } from "../../shared/profile.ts";
import { TextField } from "@applycalm/ui";
import type { SettingsState } from "../use-settings.ts";
import { readCertification } from "./form-values.ts";
import { FormPage } from "./FormPage.tsx";
import { Removal, type Removing } from "./Removal.tsx";
import { type Save, SaveRow, useProblemText, useSubmit } from "./use-submit.tsx";

interface CertificationFormProps {
  readonly route: string;
  readonly state: SettingsState;
  /** The certification to edit, or undefined for a new one. */
  readonly certification?: Certification;
  readonly save: Save<CertificationInput>;
  readonly removing?: Removing;
}

/** A certification, new or open to edit, with the one year a CV prints for it. */
export function CertificationForm({
  route,
  state,
  certification,
  save,
  removing,
}: CertificationFormProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { problems, failed, onSubmit } = useSubmit(
    (get) => readCertification(get, certification?.id ?? null),
    save,
  );
  const problem = useProblemText();
  const given = certification?.year;
  const remove =
    certification === undefined || removing === undefined ? null : (
      <Removal
        removing={removing}
        id={certification.id}
        label={t("certification.remove")}
        title={t("remove.title", { name: isolated(certification.name) })}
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
      />
      <div className="grid max-w-md grid-cols-2 gap-x-4">
        <TextField
          name="year"
          label={t("certification.year")}
          defaultValue={given === undefined ? "" : year(given, language)}
          description={t("job.yearHint", { example: year(2022, language) })}
          error={problem(problems.year)}
        />
      </div>
      <SaveRow label={t("certification.save")} failed={failed} remove={remove} />
    </FormPage>
  );
}
