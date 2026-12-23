import { AppWindow } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Contact, ContactInput } from "../../shared/profile.ts";
import { Button, TextField } from "@applycalm/ui";
import { fieldsOf, type Problem } from "../profile/form-values.ts";
import { useProblemText } from "../profile/use-submit.tsx";
import { AppearanceRow, LanguageRow, SaveFailed } from "../settings/GeneralSettings.tsx";
import type { SettingsState } from "../use-settings.ts";
import { PreferencesFields } from "./PreferencesFields.tsx";
import { readPreferences } from "./preferences.ts";
import { StepActions, StepHeading } from "./Step.tsx";

type Loaded = { readonly contact: Contact | undefined } | "loading" | "failed";

function useContact(): Loaded {
  const [loaded, setLoaded] = useState<Loaded>("loading");
  useEffect(() => {
    let current = true;
    const keep = (next: Loaded) => {
      if (current) setLoaded(next);
    };
    window.applycalm.getProfile().then(
      ({ contact }) => keep({ contact }),
      (error: unknown) => {
        // The step says the profile was not read. The cause goes to the developer console.
        console.error(error);
        keep("failed");
      },
    );
    return () => {
      current = false;
    };
  }, []);
  return loaded;
}

interface PreferencesProps {
  readonly state: SettingsState;
  /** Ends the set-up on the Workspace. */
  readonly onDone: () => void;
}

/** The interface language, and what applications ask about the person's work (Journey A step 5). */
export function Preferences({ state, onDone }: PreferencesProps) {
  const { t } = useTranslation();
  const loaded = useContact();
  return (
    <>
      <StepHeading title={t("setup.preferences.title")}>{t("setup.preferences.intro")}</StepHeading>
      <div className="flex flex-col divide-y divide-line rounded-card border border-line bg-raised">
        <LanguageRow state={state} />
        <AppearanceRow state={state} />
      </div>
      <SaveFailed state={state} />
      {loaded === "loading" ? (
        <p role="status" className="text-small text-ink-muted">
          {t("setup.preferences.reading")}
        </p>
      ) : null}
      {loaded === "failed" ? (
        <>
          <p role="alert" className="text-small text-danger">
            {t("setup.preferences.notRead")}
          </p>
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
  const save = async (input: ContactInput) => {
    setSaving(true);
    try {
      await window.applycalm.saveContact(input);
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
    const read = readPreferences(fieldsOf(event.currentTarget), contact);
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
