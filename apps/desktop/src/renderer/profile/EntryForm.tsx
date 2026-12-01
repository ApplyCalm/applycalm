import { Check } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Frame } from "../frame/Frame.tsx";
import { PageHeader } from "../frame/PageHeader.tsx";
import { useLanguage } from "../i18n.ts";
import type { Entry, Job } from "../preview/model.ts";
import { Button } from "../ui/Button.tsx";
import { CheckboxField } from "../ui/CheckboxField.tsx";
import { Dot } from "../ui/Dot.tsx";
import { TextField } from "../ui/TextField.tsx";
import type { SettingsState } from "../use-settings.ts";
import { years } from "./Profile.tsx";

interface EntryFormProps {
  readonly route: string;
  readonly job: Job;
  readonly entry: Entry;
  readonly state: SettingsState;
}

/** The form of DESIGN.md step 4: one entry of the profile, open to edit. */
export function EntryForm({ route, job, entry, state }: EntryFormProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  return (
    <Frame screen={route} current="profile" state={state}>
      <form className="flex min-w-0 flex-1 flex-col" onSubmit={(event) => event.preventDefault()}>
        <PageHeader
          title={t("entry.edit")}
          parent={{ name: t("frame.profile"), href: "#preview/profile" }}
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
            <TextField label={t("entry.name")} defaultValue={entry.name} />
            <TextField
              label={t("entry.text")}
              defaultValue={entry.text}
              description={t("entry.textHint")}
              multiline
            />
            <TextField
              label={t("entry.skills")}
              // The person edits this text, so it takes the commas its hint asks for in every
              // language. Arabic's list form joins with "و", which reads as part of a skill.
              defaultValue={entry.skills.join(", ")}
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
    </Frame>
  );
}
