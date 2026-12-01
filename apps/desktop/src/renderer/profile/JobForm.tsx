import { useTranslation } from "react-i18next";
import { AppFrame } from "../frame/AppFrame.tsx";
import { useFrameData } from "../frame/frame-data.ts";
import { year } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import type { JobInput } from "../../shared/profile.ts";
import { CheckboxField, PageHeader, TextField } from "@applycalm/ui";
import type { SettingsState } from "../use-settings.ts";
import { readJob } from "./form-values.ts";
import { type Save, SaveRow, useProblemText, useSubmit } from "./use-submit.tsx";

interface JobFormProps {
  readonly route: string;
  readonly state: SettingsState;
  readonly save: Save<JobInput>;
}

/** A new job of the profile. Its entries are added under it once it is saved. */
export function JobForm({ route, state, save }: JobFormProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { base } = useFrameData();
  const { problems, failed, onSubmit } = useSubmit(readJob, save);
  const problem = useProblemText();
  const yearHint = t("job.yearHint", { example: year(2022, language) });
  return (
    <AppFrame screen={route} current="profile" state={state}>
      <form noValidate className="flex min-w-0 flex-1 flex-col" onSubmit={onSubmit}>
        <PageHeader
          title={t("job.new")}
          parent={{ name: t("frame.profile"), href: `${base}profile` }}
        />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-2xl flex-col gap-5 px-6 py-6">
            <TextField
              name="company"
              label={t("job.company")}
              defaultValue=""
              error={problem(problems.company)}
            />
            <TextField
              name="role"
              label={t("job.role")}
              defaultValue=""
              error={problem(problems.role)}
            />
            <div className="grid max-w-md grid-cols-2 gap-x-4">
              <TextField
                name="from"
                label={t("job.from")}
                defaultValue=""
                description={yearHint}
                error={problem(problems.from)}
              />
              <TextField
                name="to"
                label={t("job.to")}
                defaultValue=""
                description={yearHint}
                error={problem(problems.to)}
              />
            </div>
            <CheckboxField name="current" label={t("job.current")} />
            <SaveRow label={t("job.save")} failed={failed} />
          </div>
        </div>
      </form>
    </AppFrame>
  );
}
