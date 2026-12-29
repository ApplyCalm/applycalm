import { type SubmitEvent, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Dialog, TextField } from "@applycalm/ui";
import { type BrowserProfile, PROFILE_NAME_MAX } from "../../shared/browser-profiles.ts";
import { nameTaken } from "../../shared/profile-names.ts";
import { useProfileName } from "../profile-name.ts";
import type { SettingsState } from "../use-settings.ts";

interface ProfileNameDialogProps {
  /** The profile to rename, or none for a new one. */
  readonly profile: BrowserProfile | undefined;
  readonly state: SettingsState;
  readonly onClose: () => void;
}

/** Holds the form still while its save runs, and says whether the person closed it meanwhile. */
function useHeldForm() {
  const form = useRef<HTMLFormElement>(null);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  /** Runs `save` with the form still, as a name typed meanwhile would go with the dialog. */
  const held = async (save: () => Promise<boolean>): Promise<"saved" | "failed" | "closed"> => {
    if (form.current !== null) form.current.inert = true;
    const saved = await save();
    // Cancel closed it already, and another one may be open in its place.
    if (!open.current) return "closed";
    if (saved || form.current === null) return saved ? "saved" : "failed";
    form.current.inert = false;
    form.current.querySelector("input")?.focus();
    return "failed";
  };
  return { formRef: form, held };
}

/** Asks for the name of a browser profile, and stays open with it when it could not be saved. */
export function ProfileNameDialog({ profile, state, onClose }: ProfileNameDialogProps) {
  const { t } = useTranslation();
  const form = useId();
  const nameOf = useProfileName();
  const isNew = profile === undefined;
  const before = isNew ? "" : nameOf(profile);
  const [draft, setDraft] = useState(before);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const { formRef, held } = useHeldForm();
  const name = draft.trim();
  const taken = nameTaken(state.settings, name, profile?.id);
  const ready = name !== "" && !taken && !saving;
  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ready) return;
    if (name === before) return onClose();
    setSaving(true);
    const ended = await held(() =>
      state.saveWith(() =>
        isNew
          ? window.applycalm.addBrowserProfile(name)
          : window.applycalm.renameBrowserProfile({ id: profile.id, name }),
      ),
    );
    if (ended === "saved") onClose();
    if (ended !== "failed") return;
    setSaving(false);
    setFailed(true);
  };
  const refused = failed ? t("settings.profiles.failed") : undefined;
  return (
    <Dialog
      open
      narrow
      onClose={onClose}
      description={isNew ? t("settings.profiles.addHelp") : undefined}
      title={isNew ? t("settings.profiles.addTitle") : t("settings.profiles.renameTitle")}
      footer={
        <>
          <Button onClick={onClose}>{t("commands.cancel")}</Button>
          <Button type="submit" form={form} kind="main" disabled={!ready}>
            {isNew ? t("settings.profiles.add") : t("settings.profiles.save")}
          </Button>
        </>
      }
    >
      <form ref={formRef} id={form} onSubmit={(event) => void submit(event)}>
        <TextField
          label={t("settings.profiles.name")}
          defaultValue={before}
          description={t("settings.profiles.nameHelp")}
          error={taken ? t("settings.profiles.taken") : refused}
          maxLength={PROFILE_NAME_MAX}
          onChange={setDraft}
        />
      </form>
    </Dialog>
  );
}
