import { useTranslation } from "react-i18next";
import { isolated } from "../format.ts";
import type { Job } from "../../shared/profile.ts";
import type { JobInput } from "@applycalm/core/profile-inputs";
import { CheckboxField, TextField } from "@applycalm/ui";
import type { SettingsState } from "../use-settings.ts";
import { readJob } from "@applycalm/core/profile-forms";
import { FormPage, YearFields } from "./FormPage.tsx";
import { Removal, type Removing } from "./Removal.tsx";
import { type Save, SaveRow, useProblemText, useSubmit } from "./use-submit.tsx";

interface JobFormProps {
  readonly route: string;
  readonly state: SettingsState;
  /** The job to edit, or undefined for a new one. */
  readonly job?: Job;
  readonly save: Save<JobInput>;
  /** How the job is removed, with its entries, once it is saved. */
  readonly removing?: Removing;
}

/** A job of the profile, new or open to edit. Its entries are added under it once it is saved. */
export function JobForm({ route, state, job, save, removing }: JobFormProps) {
  const { t } = useTranslation();
  const { problems, failed, onSubmit } = useSubmit((get) => readJob(get, job?.id ?? null), save);
  const problem = useProblemText();
  const remove =
    job === undefined || removing === undefined ? null : (
      <Removal
        removing={removing}
        id={job.id}
        label={t("job.remove")}
        title={t("remove.jobTitle", { role: isolated(job.role), company: isolated(job.company) })}
        entries={job.entries}
      />
    );
  return (
    <FormPage
      route={route}
      current="profile"
      state={state}
      title={job === undefined ? t("job.new") : t("job.edit")}
      onSubmit={onSubmit}
    >
      <TextField
        name="company"
        label={t("job.company")}
        defaultValue={job?.company ?? ""}
        error={problem(problems.company)}
      />
      <TextField
        name="role"
        label={t("job.role")}
        defaultValue={job?.role ?? ""}
        error={problem(problems.role)}
      />
      <YearFields
        from={job?.from}
        to={job?.to}
        fromError={problem(problems.from)}
        toError={problem(problems.to)}
      />
      <CheckboxField
        name="current"
        label={t("job.current")}
        defaultChecked={job !== undefined && job.to === undefined}
      />
      <SaveRow label={t("job.save")} failed={failed} remove={remove} />
    </FormPage>
  );
}
