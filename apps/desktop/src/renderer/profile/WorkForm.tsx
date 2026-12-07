import { useTranslation } from "react-i18next";
import type { Job, JobWorkInput } from "../../shared/profile.ts";
import { TextField } from "@applycalm/ui";
import type { SettingsState } from "../use-settings.ts";
import { OwnerLine } from "./EntryForm.tsx";
import { readWork } from "./form-values.ts";
import { FormPage } from "./FormPage.tsx";
import { type Save, SaveRow, useProblemText, useSubmit } from "./use-submit.tsx";

interface WorkFormProps {
  readonly route: string;
  readonly job: Job;
  readonly state: SettingsState;
  readonly save: Save<JobWorkInput>;
}

/**
 * The lines and skills an import kept on the job itself, open to edit. They print under the job
 * in a CV that shows it, as the owner chose on 2026-12-07.
 */
export function WorkForm({ route, job, state, save }: WorkFormProps) {
  const { t } = useTranslation();
  const { problems, failed, onSubmit } = useSubmit((get) => readWork(get, job.id), save);
  const problem = useProblemText();
  return (
    <FormPage
      route={route}
      current="profile"
      state={state}
      title={t("work.title")}
      onSubmit={onSubmit}
    >
      <OwnerLine owner={{ job }} />
      <TextField
        name="text"
        label={t("entry.text")}
        defaultValue={job.work?.text ?? ""}
        description={t("entry.textHint")}
        error={problem(problems.text)}
        multiline
      />
      <TextField
        name="skills"
        label={t("entry.skills")}
        // Commas in every language, as the entry form writes them.
        defaultValue={job.work?.skills.join(", ") ?? ""}
        description={t("entry.skillsHint")}
      />
      <SaveRow label={t("work.save")} failed={failed} remove={null} />
    </FormPage>
  );
}
