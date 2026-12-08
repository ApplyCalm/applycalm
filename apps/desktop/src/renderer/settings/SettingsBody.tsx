import { Monitor, Moon, Sun } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Look } from "../../shared/browser.ts";
import type { Appearance, Language } from "../../shared/settings.ts";
import { ChoiceGroup } from "@applycalm/ui";
import type { SettingsState } from "../use-settings.ts";

interface SettingsBodyProps {
  readonly state: SettingsState;
  /** Where a settings file the app could not read was kept, when that happened at start. */
  readonly setAside: string | undefined;
}

/** Says that the settings were reset, and where the file that could not be read is kept. */
function SetAsideNotice({ file }: { readonly file: string }) {
  const { t } = useTranslation();
  return (
    <p role="status" className="flex flex-wrap gap-1 text-small text-ink-muted">
      {t("settings.setAside")}
      <bdi dir="ltr">{file}</bdi>
    </p>
  );
}

/**
 * The settings themselves: the language, the appearance and the look of the browser's pages, and
 * any trouble saving them.
 */
export function SettingsBody({ state, setAside }: SettingsBodyProps) {
  const { t } = useTranslation();
  const { settings, choose, saveFailed } = state;
  return (
    <>
      {setAside === undefined ? null : <SetAsideNotice file={setAside} />}
      <ChoiceGroup<Language>
        label={t("settings.language.label")}
        value={settings.language}
        choices={[
          { value: "en", label: t("settings.language.en") },
          { value: "ar", label: t("settings.language.ar") },
        ]}
        onChange={(language) => choose({ language })}
      />
      <ChoiceGroup<Appearance>
        label={t("settings.appearance.label")}
        value={settings.appearance}
        choices={[
          { value: "light", label: t("settings.appearance.light"), icon: Sun },
          { value: "dark", label: t("settings.appearance.dark"), icon: Moon },
          { value: "system", label: t("settings.appearance.system"), icon: Monitor },
        ]}
        onChange={(appearance) => choose({ appearance })}
      />
      <ChoiceGroup<Look>
        label={t("settings.browserLook.label")}
        value={settings.browserLook ?? "system"}
        choices={[
          { value: "light", label: t("browser.lookLight") },
          { value: "dark", label: t("browser.lookDark") },
          { value: "system", label: t("browser.lookSystem") },
        ]}
        onChange={(browserLook) => choose({ browserLook })}
      />
      {saveFailed ? (
        <p role="alert" className="text-small text-danger">
          {t("settings.saveFailed")}
        </p>
      ) : null}
    </>
  );
}
