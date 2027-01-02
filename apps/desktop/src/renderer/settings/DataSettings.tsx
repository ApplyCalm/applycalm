import { use, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import type { ApplyCalmBridge } from "../../shared/bridge.ts";
import { useFrameData } from "../frame/frame-data.ts";
import { KeptFolder } from "../frame/KeptWorkspaceNotice.tsx";
import { ReportContext } from "../report/report-context.ts";
import { SettingsRow } from "./providers/SettingsRow.tsx";
import { SettingsSection } from "./SettingsSection.tsx";
import type { UseCountsBridge } from "../../shared/use-counts.ts";
import type { SettingsState } from "../use-settings.ts";
import { SaveFailed } from "./GeneralSettings.tsx";
import { type RestoreActions, RestoreRow } from "./RestoreRow.tsx";
import { UseCountsRow } from "./UseCountsRow.tsx";

type Trouble = "export" | "copy";

/** What the section's buttons do: the main process's, or the preview's made-up ones. */
export type DataActions = RestoreActions &
  UseCountsBridge &
  Pick<ApplyCalmBridge, "exportWorkspace" | "copyDiagnostics">;

interface DataSettingsProps {
  readonly actions: DataActions;
  readonly state: SettingsState;
}

function DataFeedback({
  exported,
  copied,
  trouble,
}: {
  readonly exported: string | undefined;
  readonly copied: boolean;
  readonly trouble: Trouble | undefined;
}) {
  const { t } = useTranslation();
  return (
    <>
      {exported === undefined ? null : (
        <p role="status" className="flex flex-wrap gap-1 px-4 text-small text-ink-muted">
          {t("settings.data.exported")}
          <bdi dir="ltr">{exported}</bdi>
        </p>
      )}
      {copied ? (
        <p role="status" className="px-4 text-small text-ink-muted">
          {t("settings.data.copied")}
        </p>
      ) : null}
      {trouble === undefined ? null : (
        <p role="alert" className="px-4 text-small text-danger">
          {trouble === "export" ? t("settings.data.exportFailed") : t("settings.data.copyFailed")}
        </p>
      )}
    </>
  );
}

/** Opens the report the person writes themselves. */
function ReportRow() {
  const { t } = useTranslation();
  const { start } = use(ReportContext);
  return (
    <SettingsRow
      heading="h3"
      title={t("report.title")}
      description={t("settings.data.reportDescription")}
      control={
        <Button size="small" onClick={start}>
          {t("settings.data.report")}
        </Button>
      }
    />
  );
}

/** Where a damaged workspace is kept, also once the person put the notice about it away. */
function KeptWorkspaceRow() {
  const { t } = useTranslation();
  const { keptWorkspace } = useFrameData();
  if (keptWorkspace === undefined) return null;
  return (
    <SettingsRow
      heading="h3"
      part="kept-workspace-row"
      title={t("settings.data.keptTitle")}
      description={
        <div className="flex flex-col gap-1">
          <p>{t("settings.data.keptDescription")}</p>
          <KeptFolder folder={keptWorkspace.folder} />
        </div>
      }
      control={
        <Button size="small" onClick={keptWorkspace.show}>
          {t("keptWorkspace.show")}
        </Button>
      }
    />
  );
}

interface CopySaid {
  readonly setTrouble: (trouble: Trouble | undefined) => void;
  readonly setCopied: (copied: boolean) => void;
}

/** Copies the diagnostics. The last press alone says how it went, as two can end differently. */
function useCopy({ copyDiagnostics }: DataActions, { setTrouble, setCopied }: CopySaid) {
  const pressRef = useRef(0);
  return async () => {
    const mine = (pressRef.current += 1);
    setTrouble(undefined);
    setCopied(false);
    try {
      await copyDiagnostics();
      if (mine === pressRef.current) setCopied(true);
    } catch {
      if (mine === pressRef.current) setTrouble("copy");
    }
  };
}

/** Settings' Your data: a copy of the workspace, the diagnostics for a problem report, and the counts
 * of use that ApplyCalm's own server may have. */
export function DataSettings({ actions, state }: DataSettingsProps) {
  const { t } = useTranslation();
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState<string | undefined>(undefined);
  const [copied, setCopied] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | undefined>(undefined);
  const onExport = async () => {
    setTrouble(undefined);
    setExported(undefined);
    setExporting(true);
    try {
      const result = await actions.exportWorkspace();
      if (result.kind === "exported") setExported(result.folder);
    } catch {
      setTrouble("export");
    } finally {
      setExporting(false);
    }
  };
  const onCopy = useCopy(actions, { setTrouble, setCopied });
  return (
    <SettingsSection
      title={t("settings.data.title")}
      after={
        <>
          <DataFeedback exported={exported} copied={copied} trouble={trouble} />
          <SaveFailed state={state} />
        </>
      }
    >
      <SettingsRow
        heading="h3"
        title={t("settings.data.exportTitle")}
        description={t("settings.data.exportDescription")}
        control={
          <Button size="small" disabled={exporting} onClick={() => void onExport()}>
            {t("settings.data.export")}
          </Button>
        }
      />
      <RestoreRow actions={actions} />
      <KeptWorkspaceRow />
      <SettingsRow
        heading="h3"
        title={t("settings.data.diagnosticsTitle")}
        description={t("settings.data.diagnosticsDescription")}
        control={
          <Button size="small" onClick={() => void onCopy()}>
            {t("settings.data.copyDiagnostics")}
          </Button>
        }
      />
      <ReportRow />
      <UseCountsRow state={state} countsToday={actions.countsToday} />
    </SettingsSection>
  );
}
