import { AppWindow } from "lucide-react";
import { type FormEvent, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { MarkedProfile, SetupFacts } from "../../shared/profile.ts";
import { Button, TextField } from "@applycalm/ui";
import { PreferenceFields } from "../profile/PreferenceFields.tsx";
import { fieldsOf } from "../profile/form-values.ts";
import { useNewer } from "../profile/use-newer.ts";
import { type Opened, useRowForm } from "../profile/use-row-form.tsx";
import { useProblemText } from "../profile/use-submit.tsx";
import { AppearanceRow, LanguageRow, SaveFailed } from "../settings/GeneralSettings.tsx";
import { ReadFailed } from "../ReadFailed.tsx";
import { useRead } from "../use-read.ts";
import type { SettingsState } from "../use-settings.ts";
import { PreferencesFields } from "./PreferencesFields.tsx";
import { readSetupFacts, type SetupField } from "./preferences.ts";
import { StepActions, StepHeading } from "./Step.tsx";

type Loaded = { readonly profile: MarkedProfile } | "failed";

async function readProfile(): Promise<Loaded> {
  try {
    return { profile: await window.applycalm.getProfile() };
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

/** The interface language, what applications ask about, and the job looked for (Journey A step 4). */
export function Preferences({ state, onDone }: PreferencesProps) {
  const { t } = useTranslation();
  const { loaded, setLoaded, again } = useRead(readProfile);
  const { there, taken, refused, onTake } = useNewer((profile) => setLoaded({ profile }));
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
      {typeof loaded === "object" ? (
        <WorkForm
          // The fields start anew on a newer version.
          key={taken}
          opened={{
            of: { kind: "setup" },
            profile: loaded.profile,
            there,
            onTake,
            // The contact facts are never removed, so nothing leads here.
            onLeave: onDone,
          }}
          {...{ refused, onDone }}
        />
      ) : null}
    </>
  );
}

interface WorkFormProps extends Pick<PreferencesProps, "onDone"> {
  readonly opened: Opened;
  /** Nothing was saved, as the facts changed since the step showed them. */
  readonly refused: () => Promise<void>;
}

/** The form, longer than the window, whose first field that Save can't take comes into view. */
function useWrongFieldRef(problems: Readonly<Record<string, unknown>>) {
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (Object.keys(problems).length === 0) return;
    const field = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    field?.focus({ preventScroll: true });
    field?.scrollIntoView({ block: "center" });
  }, [problems]);
  return formRef;
}

function WorkForm({ opened, refused, onDone }: WorkFormProps) {
  const { t } = useTranslation();
  const problem = useProblemText();
  const { contact, preferences } = opened.profile;
  const { problems, failed, onSubmit, clash } = useRowForm<SetupFacts, SetupField>(
    (get) => {
      const read = readSetupFacts(get, contact);
      return "nothing" in read ? { problems: {} } : read;
    },
    async (input) => {
      if (typeof (await window.applycalm.saveSetupFacts(input)) === "string") {
        await refused();
        return "stays";
      }
      onDone();
      return undefined;
    },
    opened,
  );
  const formRef = useWrongFieldRef(problems);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    if ("nothing" in readSetupFacts(fieldsOf(event.currentTarget), contact)) {
      event.preventDefault();
      onDone();
    } else onSubmit(event);
  };
  return (
    <form ref={formRef} noValidate onSubmit={submit} className="flex flex-col gap-5">
      <div data-held className="flex flex-col gap-5">
        <h3 className="text-heading font-medium">{t("setup.preferences.work")}</h3>
        {contact === undefined ? (
          <TextField
            name="name"
            label={t("contact.name")}
            defaultValue=""
            error={problem(problems.name)}
          />
        ) : null}
        <PreferencesFields contact={contact} problems={problems} />
        <h3 className="text-heading font-medium">{t("preferences.title")}</h3>
        <PreferenceFields preferences={preferences} problems={problems} />
        {clash}
      </div>
      <StepActions onSkip={onDone}>
        {failed ? (
          <p role="alert" className="basis-full text-small text-danger">
            {t("profile.saveFailed")}
          </p>
        ) : null}
        <Button type="submit" kind="main" icon={AppWindow}>
          {t("setup.preferences.finish")}
        </Button>
      </StepActions>
    </form>
  );
}
