import { Check } from "lucide-react";
import { useTranslation } from "react-i18next";
import { AppFrame } from "../frame/AppFrame.tsx";
import { useFrameData } from "../frame/frame-data.ts";
import { useLanguage } from "../i18n.ts";
import type { Entry, Job } from "../preview/model.ts";
import { Button, CheckboxField, Dot, PageHeader, TextField } from "@applycalm/ui";
import type { SettingsState } from "../use-settings.ts";
import { years } from "./Profile.tsx";

interface EntryFormProps {
  readonly route: string;
  readonly job: Job;
  /** The entry to edit, or undefined for a new entry of the job. */
  readonly entry: Entry | undefined;
  readonly state: SettingsState;
}

/** One entry of the profile, open to edit, or a new one under its job. */
export function EntryForm({ route, job, entry, state }: EntryFormProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { base } = useFrameData();
  return (
    <AppFrame screen={route} current="profile" state={state}>
      <form className="flex min-w-0 flex-1 flex-col" onSubmit={(event) => event.preventDefault()}>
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
              <Dot />
              {years(t, language, job.from, job.to)}
            </p>
            <TextField label={t("entry.name")} defaultValue={entry?.name ?? ""} />
            <TextField
              label={t("entry.text")}
              defaultValue={entry?.text ?? ""}
              description={t("entry.textHint")}
              multiline
            />
            <TextField
              label={t("entry.skills")}
              // The person edits this text, so it takes the commas its hint asks for in every
              // language. Arabic's list form joins with "و", which reads as part of a skill.
              defaultValue={entry?.skills.join(", ") ?? ""}
              description={t("entry.skillsHint")}
            />
            <CheckboxField label={t("entry.useInCvs")} defaultChecked />
            {/* Save stands by the fields it saves, not in the header (DESIGN.md, What generic looks like). */}
            <Button type="submit" kind="main" icon={Check} className="self-start">
              {t("entry.save")}
            </Button>
          </div>
        </div>
      </form>
    </AppFrame>
  );
}
