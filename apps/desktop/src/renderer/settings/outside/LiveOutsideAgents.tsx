import { Button } from "@applycalm/ui";
import { useEffect, useRef, useState } from "react";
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
  const again = useRef<() => void>(undefined);
  useEffect(() => {
    const reader = latestReads(setView);
    const load = () => void reader.read(readView);
    again.current = load;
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
        <div className="flex flex-col items-start gap-3 px-4 py-3">
          <p role="alert" className="text-small text-danger">
            {t("settings.outside.loadFailed")}
          </p>
          <Button size="small" onClick={() => again.current?.()}>
            {t("settings.outside.tryAgain")}
          </Button>
        </div>
      </SettingsSection>
    );
  return <OutsideAgents view={view} actions={window.applycalm} />;
}
