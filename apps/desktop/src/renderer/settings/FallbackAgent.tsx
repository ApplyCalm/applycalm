// The agent that starts new applications while the default one is at its usage limit, as T3 Code's
// fallback model. There is none until the person picks one.
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import { defaultAgent, fallbackAfter } from "../../shared/fallback.ts";
import type { Agent } from "../../shared/job.ts";
import type { Settings } from "../../shared/settings.ts";
import { latestReads } from "../latest.ts";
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

/**
 * Whether the fallback agent stops at the default one's limit. The main process says so, as two
 * Codex accounts can be one folder.
 */
function useShares(settings: Settings, visible: boolean): boolean {
  const [read, setRead] = useState<{ readonly settings: Settings; readonly shares: boolean }>();
  useEffect(() => {
    if (!visible) return undefined;
    const reads = latestReads(setRead);
    void reads.read(async () => {
      try {
        return { settings, shares: await window.applycalm.fallbackShares() };
      } catch (error) {
        // The line only helps the person choose, and the main process still refuses such an agent.
        console.error(error);
        return undefined;
      }
    });
    return reads.stop;
  }, [settings, visible]);
  return read?.settings === settings && read.shares;
}

export function FallbackAgent({ state, visible }: FallbackAgentProps) {
  const { t } = useTranslation();
  const row = useRef<HTMLDivElement>(null);
  const { settings, saveWith } = state;
  const { fallback } = settings;
  const shown = shownIn(settings);
  const pick = async (change: Partial<Agent>) => {
    const kept = await saveWith(async (latest) => {
      const next = fallbackAfter(latest, shown, change);
      return next && window.applycalm.changeSettings({ fallback: next });
    });
    if (!kept) throw new Error("The fallback agent was not saved.");
    return true;
  };
  const remove = async () => {
    if (!(await saveWith(() => window.applycalm.changeSettings({ fallback: null })))) return;
    // The button went with the pick, and the focus goes to the picker beside it.
    row.current?.querySelector<HTMLElement>("[data-part=agent-picker]")?.focus();
  };
  const same = useShares(settings, visible);
  return (
    <SettingsSection title={t("settings.fallback.section")} part="fallback-agent">
      <SettingsRow
        heading="h3"
        title={t("settings.fallback.label")}
        description={t("settings.fallback.description")}
      >
        <div ref={row} data-part="agent-field" className="flex items-center gap-2">
          <SettingsAgentPicker
            agent={shown}
            settings={settings}
            settingsOpen={!visible}
            none={fallback === undefined ? t("settings.fallback.none") : null}
            applies={t("settings.fallback.applies")}
            name={t("settings.fallback.label")}
            onPick={pick}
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
