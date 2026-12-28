import { AppWindow } from "lucide-react";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Contact, SetupFacts } from "../../shared/profile.ts";
import { Button, TextField } from "@applycalm/ui";
import { fieldsOf } from "../profile/form-values.ts";
import type { Problem } from "@applycalm/core/profile-forms";
import { useProblemText } from "../profile/use-submit.tsx";
import { AppearanceRow, LanguageRow, SaveFailed } from "../settings/GeneralSettings.tsx";
import { ReadFailed } from "../ReadFailed.tsx";
import { useRead } from "../use-read.ts";
import type { SettingsState } from "../use-settings.ts";
import { PreferencesFields } from "./PreferencesFields.tsx";
import { readSetupFacts } from "./preferences.ts";
import { StepActions, StepHeading } from "./Step.tsx";

type Loaded = { readonly contact: Contact | undefined } | "failed";

async function readContact(): Promise<Loaded> {
  try {
    return { contact: (await window.applycalm.getProfile()).contact };
  } catch (error) {
    // The step says the profile was not read. The cause goes to the developer console.
    console.error(error);
    return "failed";
  }
}

interface PreferencesProps {
  readonly state: SettingsState;
  /** Ends the set-up on the Workspace. */
  readonly onDone: () => void;
}

/** The interface language, and what applications ask about the person's work (Journey A step 5). */
export function Preferences({ state, onDone }: PreferencesProps) {
  const { t } = useTranslation();
  const { loaded, again } = useRead(readContact);
  return (
    <>
      <StepHeading title={t("setup.preferences.title")}>{t("setup.preferences.intro")}</StepHeading>
      <div className="flex flex-col divide-y divide-line rounded-card border border-line bg-raised">
        <LanguageRow state={state} />
        <AppearanceRow state={state} />
      </div>
      <SaveFailed state={state} />
      {loaded === undefined ? (
        <p role="status" className="text-small text-ink-muted">
          {t("setup.preferences.reading")}
        </p>
      ) : null}
      {loaded === "failed" ? (
        <>
          <ReadFailed small words={t("setup.preferences.notRead")} again={again} />
          <StepActions onSkip={onDone} />
        </>
      ) : null}
      {typeof loaded === "object" ? <WorkForm contact={loaded.contact} onDone={onDone} /> : null}
    </>
  );
}

function WorkForm({
  contact,
  onDone,
}: Pick<PreferencesProps, "onDone"> & { readonly contact: Contact | undefined }) {
  const { t } = useTranslation();
  const problem = useProblemText();
  const [name, setName] = useState<Problem>();
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const save = async (input: SetupFacts) => {
    setSaving(true);
    try {
      await window.applycalm.saveSetupFacts(input);
      onDone();
    } catch (error) {
      // The form says nothing was saved. The cause goes to the developer console.
      console.error(error);
      setFailed(true);
      setSaving(false);
    }
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setFailed(false);
    const read = readSetupFacts(fieldsOf(event.currentTarget), contact);
    setName("problems" in read ? read.problems.name : undefined);
    if ("nothing" in read) onDone();
    else if ("input" in read) void save(read.input);
  };
  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      <h3 className="text-heading font-medium">{t("setup.preferences.work")}</h3>
      {contact === undefined ? (
        <TextField name="name" label={t("contact.name")} defaultValue="" error={problem(name)} />
      ) : null}
      <PreferencesFields contact={contact} />
      {failed ? (
        <p role="alert" className="text-small text-danger">
          {t("profile.saveFailed")}
        </p>
      ) : null}
      <StepActions onSkip={onDone}>
        <Button type="submit" kind="main" icon={AppWindow}>
          {t("setup.preferences.finish")}
        </Button>
      </StepActions>
    </form>
  );
}
