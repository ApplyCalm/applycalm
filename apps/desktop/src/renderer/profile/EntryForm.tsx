import { useTranslation } from "react-i18next";
import { AppFrame } from "../frame/AppFrame.tsx";
import { useFrameData } from "../frame/frame-data.ts";
import { useLanguage } from "../i18n.ts";
import type { Entry, EntryInput, Job } from "../../shared/profile.ts";
import { CheckboxField, Dot, PageHeader, TextField } from "@applycalm/ui";
import type { SettingsState } from "../use-settings.ts";
import { readEntry } from "./form-values.ts";
import { years } from "./Profile.tsx";
import { type Save, SaveRow, useProblemText, useSubmit } from "./use-submit.tsx";

interface EntryFormProps {
  readonly route: string;
  readonly job: Job;
  /** The entry to edit, or undefined for a new entry of the job. */
  readonly entry: Entry | undefined;
  readonly state: SettingsState;
  readonly save: Save<EntryInput>;
}

/** One entry of the profile, open to edit, or a new one under its job. */
export function EntryForm({ route, job, entry, state, save }: EntryFormProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { base } = useFrameData();
  const place = { jobId: job.id, entryId: entry?.id ?? null };
  const { problems, failed, onSubmit } = useSubmit((get) => readEntry(get, place), save);
  const problem = useProblemText();
  return (
    <AppFrame screen={route} current="profile" state={state}>
      <form noValidate className="flex min-w-0 flex-1 flex-col" onSubmit={onSubmit}>
        <PageHeader
          title={entry === undefined ? t("entry.new") : t("entry.edit")}
          parent={{ name: t("frame.profile"), href: `${base}profile` }}
        />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-2xl flex-col gap-5 px-6 py-6">
            <p className="flex flex-wrap items-center gap-x-2 text-small text-ink-muted">
              <bdi>{job.company}</bdi>
              <Dot />
              <bdi>{job.role}</bdi>
              {job.from === undefined ? null : (
                <>
                  <Dot />
                  {years(t, language, job.from, job.to)}
                </>
              )}
            </p>
            <TextField
              name="name"
              label={t("entry.name")}
              defaultValue={entry?.name ?? ""}
              error={problem(problems.name)}
            />
            <TextField
              name="text"
              label={t("entry.text")}
              defaultValue={entry?.text ?? ""}
              description={t("entry.textHint")}
              error={problem(problems.text)}
              multiline
            />
            <TextField
              name="skills"
              label={t("entry.skills")}
              // The person edits this text, so it takes the commas its hint asks for in every
              // language. Arabic's list form joins with "و", which reads as part of a skill.
              defaultValue={entry?.skills.join(", ") ?? ""}
              description={t("entry.skillsHint")}
            />
            <CheckboxField
              name="use"
              label={t("entry.useInCvs")}
              defaultChecked={entry?.useInCvs ?? true}
            />
            <SaveRow label={t("entry.save")} failed={failed} />
          </div>
        </div>
      </form>
    </AppFrame>
  );
}
