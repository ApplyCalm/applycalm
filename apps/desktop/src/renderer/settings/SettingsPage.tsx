import type { ReactNode } from "react";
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
  /** The Providers section: the person's own, or the preview's made-up one. */
  readonly providers: ReactNode;
  /** Shows live-only sections (confirmed sites, export, diagnostics). */
  readonly live?: boolean;
}

/** Settings as a page of the frame, with the frame's page header. */
export function SettingsPage(props: SettingsPageProps) {
  const { route, state, setAside, providers, live = false } = props;
  const { t } = useTranslation();
  return (
    <AppFrame screen={route} current="settings" state={state}>
      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader title={t("frame.settings")} />
        <div className="flex flex-col gap-6 overflow-y-auto px-4 py-6">
          <SettingsBody state={state} setAside={setAside} />
          {providers}
          {live ? <LiveSettingsSections state={state} /> : null}
        </div>
      </div>
    </AppFrame>
  );
}
