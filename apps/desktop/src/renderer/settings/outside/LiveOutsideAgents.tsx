import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { OutsideAgentsView } from "../../../shared/outside-agents.ts";
import { latestReads } from "../../latest.ts";
import { SettingsSection } from "../SettingsSection.tsx";
import { OutsideAgents } from "./OutsideAgents.tsx";

const readView = (): Promise<OutsideAgentsView | "failed"> =>
  window.applycalm.getOutsideAgents().catch(() => "failed" as const);

/** The person's choice for the agents outside the app, read again at each change it tells of. */
export function LiveOutsideAgents() {
  const { t } = useTranslation();
  const [view, setView] = useState<OutsideAgentsView | "failed" | undefined>(undefined);
  useEffect(() => {
    const reader = latestReads(setView);
    const load = () => void reader.read(readView);
    load();
    const stop = window.applycalm.onOutsideAgentsChanged(load);
    return () => {
      stop();
      reader.stop();
    };
  }, []);
  if (view === undefined) return null;
  if (view === "failed")
    return (
      <SettingsSection
        title={t("settings.outside.section")}
        description={t("settings.outside.sectionDescription")}
      >
        <p role="alert" className="px-4 py-3 text-small text-danger">
          {t("settings.outside.loadFailed")}
        </p>
      </SettingsSection>
    );
  return <OutsideAgents view={view} actions={window.applycalm} />;
}
