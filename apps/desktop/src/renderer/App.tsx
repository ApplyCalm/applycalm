import { DirectionProvider } from "@base-ui/react/direction-provider";
import { Monitor, Moon, Sun } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { directionOf, type Appearance, type Language, type Settings } from "../shared/settings.ts";
import { ChoiceGroup } from "./ChoiceGroup.tsx";
import { showLanguage } from "./i18n.ts";

export function App({ initial }: { readonly initial: Settings }) {
  const { t, i18n } = useTranslation();
  const [settings, setSettings] = useState(initial);
  const [saveFailed, setSaveFailed] = useState(false);

  async function save(next: Settings): Promise<void> {
    const saved = await window.applycalm.setSettings(next);
    if (saved.language !== i18n.language) {
      await i18n.changeLanguage(saved.language);
      showLanguage(i18n, saved.language);
    }
    setSettings(saved);
    setSaveFailed(false);
  }

  function choose(next: Settings): void {
    save(next).catch((error: unknown) => {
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
          <ChoiceGroup<Language>
            label={t("settings.language.label")}
            value={settings.language}
            choices={[
              { value: "en", label: t("settings.language.en") },
              { value: "ar", label: t("settings.language.ar") },
            ]}
            onChange={(language) => choose({ ...settings, language })}
          />
          <ChoiceGroup<Appearance>
            label={t("settings.appearance.label")}
            value={settings.appearance}
            choices={[
              { value: "light", label: t("settings.appearance.light"), icon: Sun },
              { value: "dark", label: t("settings.appearance.dark"), icon: Moon },
              { value: "system", label: t("settings.appearance.system"), icon: Monitor },
            ]}
            onChange={(appearance) => choose({ ...settings, appearance })}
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
