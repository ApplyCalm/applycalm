import { Check } from "lucide-react";
import { useTranslation } from "react-i18next";
import { AppFrame } from "../frame/AppFrame.tsx";
import { useFrameData } from "../frame/frame-data.ts";
import { year } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import { Button, CheckboxField, PageHeader, TextField } from "@applycalm/ui";
import type { SettingsState } from "../use-settings.ts";

interface JobFormProps {
  readonly route: string;
  readonly state: SettingsState;
}

/** A new job of the profile. Its entries are added under it once it is saved. */
export function JobForm({ route, state }: JobFormProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { base } = useFrameData();
  const yearHint = t("job.yearHint", { example: year(2022, language) });
  return (
    <AppFrame screen={route} current="profile" state={state}>
      <form className="flex min-w-0 flex-1 flex-col" onSubmit={(event) => event.preventDefault()}>
        <PageHeader
          title={t("job.new")}
          parent={{ name: t("frame.profile"), href: `${base}profile` }}
        />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-2xl flex-col gap-5 px-6 py-6">
            <TextField label={t("job.company")} defaultValue="" />
            <TextField label={t("job.role")} defaultValue="" />
            <div className="grid max-w-md grid-cols-2 gap-x-4">
              <TextField label={t("job.from")} defaultValue="" description={yearHint} />
              <TextField label={t("job.to")} defaultValue="" description={yearHint} />
            </div>
            <CheckboxField label={t("job.current")} />
            <Button type="submit" kind="main" icon={Check} className="self-start">
              {t("job.save")}
            </Button>
          </div>
        </div>
      </form>
    </AppFrame>
  );
}
