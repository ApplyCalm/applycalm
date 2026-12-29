import { useTranslation } from "react-i18next";
import { AppFrame } from "../frame/AppFrame.tsx";
import { useFrameData } from "../frame/frame-data.ts";
import type { Contact, Marked } from "../../shared/profile.ts";
import type { ContactInput } from "@applycalm/core/profile-inputs";
import { PageHeader, TextField } from "@applycalm/ui";
import type { SettingsState } from "../use-settings.ts";
import { readContact } from "@applycalm/core/profile-forms";
import { type Save, SaveRow, useProblemText } from "./use-submit.tsx";
import { type Opened, useRowForm } from "./use-row-form.tsx";

interface ContactFormProps {
  readonly route: string;
  /** The facts saved before, or undefined when the person gives them for the first time. */
  readonly contact: Contact | undefined;
  readonly state: SettingsState;
  readonly opened: Opened;
  readonly save: Save<Marked<ContactInput>>;
}

/** The facts of one line, two to a line. */
function ShortFacts({ contact }: { readonly contact: Contact | undefined }) {
  const { t } = useTranslation();
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-5">
      <TextField name="email" label={t("profile.email")} defaultValue={contact?.email ?? ""} />
      <TextField name="phone" label={t("profile.phone")} defaultValue={contact?.phone ?? ""} />
      <TextField name="place" label={t("profile.place")} defaultValue={contact?.place ?? ""} />
      <TextField name="notice" label={t("profile.notice")} defaultValue={contact?.notice ?? ""} />
    </div>
  );
}

/** The facts of several lines, each in a box with one line for each item. */
function LineFacts({ contact }: { readonly contact: Contact | undefined }) {
  const { t } = useTranslation();
  return (
    <>
      <TextField
        name="links"
        label={t("profile.links")}
        defaultValue={contact?.links.join("\n") ?? ""}
        description={t("contact.linksHint")}
        multiline
        rows={2}
      />
      <TextField
        name="rightToWork"
        label={t("profile.rightToWork")}
        defaultValue={contact?.rightToWork.join("\n") ?? ""}
        description={t("contact.rightToWorkHint")}
        multiline
        rows={2}
      />
      <TextField
        name="languages"
        label={t("profile.languages")}
        defaultValue={contact?.languages.join("\n") ?? ""}
        description={t("contact.languagesHint")}
        multiline
        rows={2}
      />
    </>
  );
}

/** The person's contact facts. Short facts sit two to a line, and a fact of several lines takes a box. */
export function ContactForm({ route, contact, state, opened, save }: ContactFormProps) {
  const { t } = useTranslation();
  const { base } = useFrameData();
  const { problems, failed, onSubmit, clash } = useRowForm(readContact, save, opened);
  const problem = useProblemText();
  return (
    <AppFrame screen={route} current="profile" state={state}>
      <form noValidate className="flex min-w-0 flex-1 flex-col" onSubmit={onSubmit}>
        <PageHeader
          title={t("contact.title")}
          parent={{ name: t("frame.profile"), href: `${base}profile` }}
        />
        <div className="min-h-0 flex-1 page-scroll overflow-y-auto">
          <div data-held className="mx-auto flex max-w-2xl flex-col gap-5 px-6 py-6">
            <TextField
              name="name"
              label={t("contact.name")}
              defaultValue={contact?.name ?? ""}
              error={problem(problems.name)}
            />
            <TextField
              name="headline"
              label={t("contact.headline")}
              defaultValue={contact?.headline ?? ""}
              description={t("contact.headlineHint")}
            />
            <ShortFacts contact={contact} />
            <LineFacts contact={contact} />
            {clash}
            <SaveRow label={t("contact.save")} failed={failed} />
          </div>
        </div>
      </form>
    </AppFrame>
  );
}
