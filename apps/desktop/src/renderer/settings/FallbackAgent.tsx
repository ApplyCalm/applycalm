// The agent that starts new applications while the default one is at its usage limit, as T3 Code's
// fallback model. There is none until the person picks one.
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import { defaultAgent, pickedOn } from "../../shared/fallback.ts";
import type { Agent } from "../../shared/job.ts";
import { sameLimit } from "../../shared/limits.ts";
import type { Settings } from "../../shared/settings.ts";
import type { SettingsState } from "../use-settings.ts";
import { SettingsAgentPicker } from "../workspace/SettingsAgentPicker.tsx";
import { SettingsRow } from "./providers/SettingsRow.tsx";
import { SettingsSection } from "./SettingsSection.tsx";

interface FallbackAgentProps {
  readonly state: SettingsState;
  /** Its section shows, so the picker may read the models. */
  readonly visible: boolean;
}

const shownIn = (settings: Settings): Agent => settings.fallback ?? defaultAgent(settings);

export function FallbackAgent({ state, visible }: FallbackAgentProps) {
  const { t } = useTranslation();
  const row = useRef<HTMLDivElement>(null);
  const { settings, saveWith } = state;
  const { fallback } = settings;
  const save = (next: (from: Settings) => Agent | null) =>
    saveWith((latest) => window.applycalm.changeSettings({ fallback: next(latest) }));
  const remove = async () => {
    if (!(await save(() => null))) return;
    // The button went with the pick, and the focus goes to the picker beside it.
    row.current?.querySelector<HTMLElement>("[data-part=agent-picker]")?.focus();
  };
  const same = fallback !== undefined && sameLimit(fallback, defaultAgent(settings));
  return (
    <SettingsSection title={t("settings.fallback.section")} part="fallback-agent">
      <SettingsRow
        heading="h3"
        title={t("settings.fallback.label")}
        description={t("settings.fallback.description")}
      >
        <div ref={row} data-part="agent-field" className="flex items-center gap-2">
          <SettingsAgentPicker
            agent={shownIn(settings)}
            settings={settings}
            settingsOpen={!visible}
            none={fallback === undefined ? t("settings.fallback.none") : null}
            applies={t("settings.fallback.applies")}
            name={t("settings.fallback.label")}
            onPick={(change) => save((from) => pickedOn(shownIn(from), change))}
          />
          {fallback === undefined ? null : (
            <Button size="small" className="h-9" onClick={() => void remove()}>
              {t("settings.fallback.remove")}
            </Button>
          )}
        </div>
        {same ? (
          <p role="status" className="text-small">
            {t("settings.fallback.same")}
          </p>
        ) : null}
      </SettingsRow>
    </SettingsSection>
  );
}
