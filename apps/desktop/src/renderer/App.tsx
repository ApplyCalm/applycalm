import { DirectionProvider } from "@base-ui/react/direction-provider";
import { Monitor, Moon, Sun } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  directionOf,
  type Appearance,
  type Language,
  type Settings,
  type SettingsChange,
} from "../shared/settings.ts";
import { ChoiceGroup } from "./ChoiceGroup.tsx";
import { showLanguage } from "./i18n.ts";

interface AppProps {
  readonly initial: Settings;
  /** Where a settings file the app could not read was kept, when that happened at start. */
  readonly setAside: string | undefined;
}

/** Says that the settings were reset, and where the file that could not be read is kept. */
function SetAsideNotice({ file }: { readonly file: string }) {
  const { t } = useTranslation();
  return (
    <p role="status" className="flex flex-wrap gap-1 text-sm text-ink-muted">
      {t("settings.setAside")}
      <bdi dir="ltr">{file}</bdi>
    </p>
  );
}

export function App({ initial, setAside }: AppProps) {
  const { t, i18n } = useTranslation();
  const [settings, setSettings] = useState(initial);
  const [saveFailed, setSaveFailed] = useState(false);
  const pending = useRef<Promise<void>>(Promise.resolve());

  async function save(change: SettingsChange): Promise<void> {
    const saved = await window.applycalm.changeSettings(change);
    if (saved.language !== i18n.language) {
      await i18n.changeLanguage(saved.language);
      showLanguage(i18n, saved.language);
    }
    setSettings(saved);
    setSaveFailed(false);
  }

  // One change at a time, so the page shows each answer in the order the choices were made.
  function choose(change: SettingsChange): void {
    pending.current = pending.current
      .then(() => save(change))
      .catch((error: unknown) => {
        // The person sees that the choice was not kept. The cause goes to the developer console.
        console.error(error);
        setSaveFailed(true);
      });
  }

  return (
    <DirectionProvider direction={directionOf(settings.language)}>
      <div className="flex min-h-screen flex-col bg-surface text-ink">
        <header className="flex items-center border-b border-line px-6 py-3">
          <h1 className="text-base font-semibold">{t("product")}</h1>
        </header>
        <main className="flex flex-col gap-6 px-6 py-6">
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
          {saveFailed ? (
            <p role="alert" className="text-sm text-danger">
              {t("settings.saveFailed")}
            </p>
          ) : null}
        </main>
      </div>
    </DirectionProvider>
  );
}
