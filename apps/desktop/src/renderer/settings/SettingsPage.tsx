import { useTranslation } from "react-i18next";
import { PageHeader } from "@applycalm/ui";
import { LiveSettingsSections } from "./LiveSettingsSections.tsx";
import { SettingsBody } from "./SettingsBody.tsx";
import { AppFrame } from "../frame/AppFrame.tsx";
import type { SettingsState } from "../use-settings.ts";

interface SettingsPageProps {
  readonly route: string;
  readonly state: SettingsState;
  /** Where a settings file the app could not read was kept, when that happened at start. */
  readonly setAside: string | undefined;
  /** Shows live-only sections (Codex status, confirmed sites, export, diagnostics). */
  readonly live?: boolean;
}

/** Settings as a page of the frame, with the frame's page header. */
export function SettingsPage({ route, state, setAside, live = false }: SettingsPageProps) {
  const { t } = useTranslation();
  return (
    <AppFrame screen={route} current="settings" state={state}>
      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader title={t("frame.settings")} />
        <div className="flex flex-col gap-6 overflow-y-auto px-4 py-6">
          <SettingsBody state={state} setAside={setAside} />
          {live ? <LiveSettingsSections state={state} /> : null}
        </div>
      </div>
    </AppFrame>
  );
}
