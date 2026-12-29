import type { Problem } from "@applycalm/core/profile-forms";
import type { ContactInput } from "@applycalm/core/profile-inputs";
import { useTranslation } from "react-i18next";
import type { Contact } from "../../shared/profile.ts";
import { TextField } from "@applycalm/ui";
import { useProblemText } from "../profile/use-submit.tsx";

interface PreferencesFieldsProps {
  readonly contact: Contact | undefined;
  readonly problems: Partial<Record<keyof ContactInput, Problem>>;
}

/**
 * What an application asks about the person's work, from the facts the profile keeps today. The
 * profile's own preferences, such as target roles and salary, belong here once it keeps them.
 */
export function PreferencesFields({ contact, problems }: PreferencesFieldsProps) {
  const { t } = useTranslation();
  const problem = useProblemText();
  return (
    <>
      <div className="grid grid-cols-2 gap-x-4">
        <TextField
          name="place"
          label={t("profile.place")}
          defaultValue={contact?.place ?? ""}
          error={problem(problems.place)}
        />
        <TextField
          name="notice"
          label={t("profile.notice")}
          defaultValue={contact?.notice ?? ""}
          error={problem(problems.notice)}
        />
      </div>
      <TextField
        name="rightToWork"
        label={t("profile.rightToWork")}
        defaultValue={contact?.rightToWork.join("\n") ?? ""}
        description={t("contact.rightToWorkHint")}
        error={problem(problems.rightToWork)}
        multiline
        rows={2}
      />
      <TextField
        name="languages"
        label={t("profile.languages")}
        defaultValue={contact?.languages.join("\n") ?? ""}
        description={t("contact.languagesHint")}
        error={problem(problems.languages)}
        multiline
        rows={2}
      />
    </>
  );
}
