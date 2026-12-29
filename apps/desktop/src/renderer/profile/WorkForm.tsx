import { useTranslation } from "react-i18next";
import type { Job, Marked } from "../../shared/profile.ts";
import { type JobWorkInput, WORK_TEXT_MAX } from "@applycalm/core/profile-inputs";
import { TextField } from "@applycalm/ui";
import type { SettingsState } from "../use-settings.ts";
import { OwnerLine } from "./EntryForm.tsx";
import { readWork, skillsText } from "@applycalm/core/profile-forms";
import { FormPage } from "./FormPage.tsx";
import { type Save, SaveRow, useProblemText } from "./use-submit.tsx";
import { type Opened, useRowForm } from "./use-row-form.tsx";

interface WorkFormProps {
  readonly route: string;
  readonly job: Job;
  readonly state: SettingsState;
  readonly opened: Opened;
  readonly save: Save<Marked<JobWorkInput>>;
}

/**
 * The lines and skills an import kept on the job itself, open to edit. They print under the job
 * in a CV that shows it, as the owner chose on 2026-12-07.
 */
export function WorkForm({ route, job, state, opened, save }: WorkFormProps) {
  const { t } = useTranslation();
  const { problems, failed, onSubmit, clash } = useRowForm(
    (get) => readWork(get, job),
    save,
    opened,
  );
  const problem = useProblemText(WORK_TEXT_MAX);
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
        defaultValue={skillsText(job.work?.skills ?? [])}
        description={t("entry.skillsHint")}
        error={problem(problems.skills, "skills")}
      />
      {clash}
      <SaveRow label={t("work.save")} failed={failed} remove={null} />
    </FormPage>
  );
}
