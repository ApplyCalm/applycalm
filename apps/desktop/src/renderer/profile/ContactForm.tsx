import { Check } from "lucide-react";
import { useTranslation } from "react-i18next";
import { AppFrame } from "../frame/AppFrame.tsx";
import { useFrameData } from "../frame/frame-data.ts";
import type { Contact } from "../preview/model.ts";
import { Button, PageHeader, TextField } from "@applycalm/ui";
import type { SettingsState } from "../use-settings.ts";

interface ContactFormProps {
  readonly route: string;
  /** The facts saved before, or undefined when the person gives them for the first time. */
  readonly contact: Contact | undefined;
  readonly state: SettingsState;
}

/** The person's contact facts. Short facts sit two to a line, and a fact of several lines takes a box. */
export function ContactForm({ route, contact, state }: ContactFormProps) {
  const { t } = useTranslation();
  const { base } = useFrameData();
  return (
    <AppFrame screen={route} current="profile" state={state}>
      <form className="flex min-w-0 flex-1 flex-col" onSubmit={(event) => event.preventDefault()}>
        <PageHeader
          title={t("contact.title")}
          parent={{ name: t("frame.profile"), href: `${base}profile` }}
        />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-2xl flex-col gap-5 px-6 py-6">
            <TextField label={t("contact.name")} defaultValue={contact?.name ?? ""} />
            <TextField
              label={t("contact.headline")}
              defaultValue={contact?.headline ?? ""}
              description={t("contact.headlineHint")}
            />
            <div className="grid grid-cols-2 gap-x-4 gap-y-5">
              <TextField label={t("profile.email")} defaultValue={contact?.email ?? ""} />
              <TextField label={t("profile.phone")} defaultValue={contact?.phone ?? ""} />
              <TextField label={t("profile.place")} defaultValue={contact?.place ?? ""} />
              <TextField label={t("profile.notice")} defaultValue={contact?.notice ?? ""} />
            </div>
            <TextField
              label={t("profile.links")}
              defaultValue={contact?.links.join("\n") ?? ""}
              description={t("contact.linksHint")}
              multiline
              rows={2}
            />
            <TextField
              label={t("profile.rightToWork")}
              defaultValue={contact?.rightToWork.join("\n") ?? ""}
              description={t("contact.rightToWorkHint")}
              multiline
              rows={2}
            />
            <TextField
              label={t("profile.languages")}
              defaultValue={contact?.languages.join("\n") ?? ""}
              description={t("contact.languagesHint")}
              multiline
              rows={2}
            />
            <Button type="submit" kind="main" icon={Check} className="self-start">
              {t("contact.save")}
            </Button>
          </div>
        </div>
      </form>
    </AppFrame>
  );
}
