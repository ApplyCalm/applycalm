import { type SubmitEvent, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Dialog, TextField } from "@applycalm/ui";
import {
  type BrowserProfile,
  PROFILE_NAME_MAX,
  profilesOf,
} from "../../shared/browser-profiles.ts";
import { useProfileName } from "../profile-name.ts";
import type { SettingsState } from "../use-settings.ts";

interface ProfileNameDialogProps {
  /** The profile to rename, or none for a new one. */
  readonly profile: BrowserProfile | undefined;
  readonly state: SettingsState;
  readonly onClose: () => void;
}

/** Asks for the name of a browser profile, and stays open with it when it could not be saved. */
export function ProfileNameDialog({ profile, state, onClose }: ProfileNameDialogProps) {
  const { t } = useTranslation();
  const form = useId();
  const nameOf = useProfileName();
  const before = profile === undefined ? "" : nameOf(profile);
  const [draft, setDraft] = useState(before);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const name = draft.trim();
  // Two of one name could not be told apart, also where a name reads as the first one's own word.
  const taken = profilesOf(state.settings).some(
    (one) => one.id !== profile?.id && nameOf(one) === name,
  );
  const ready = name !== "" && !taken && !saving;
  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ready) return;
    if (name === before) return onClose();
    setSaving(true);
    const saved = await state.saveWith(() =>
      profile === undefined
        ? window.applycalm.addBrowserProfile(name)
        : window.applycalm.renameBrowserProfile({ id: profile.id, name }),
    );
    if (saved) return onClose();
    setSaving(false);
    setFailed(true);
  };
  const refused = failed ? t("settings.profiles.failed") : undefined;
  return (
    <Dialog
      open
      narrow
      onClose={onClose}
      title={
        profile === undefined ? t("settings.profiles.addTitle") : t("settings.profiles.renameTitle")
      }
      footer={
        <>
          <Button onClick={onClose}>{t("commands.cancel")}</Button>
          <Button type="submit" form={form} kind="main" disabled={!ready}>
            {profile === undefined ? t("settings.profiles.add") : t("settings.profiles.save")}
          </Button>
        </>
      }
    >
      <form id={form} onSubmit={(event) => void submit(event)}>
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
