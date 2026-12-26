import { use, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import type { ApplyCalmBridge } from "../../shared/bridge.ts";
import { ReportContext } from "../report/report-context.ts";
import { SettingsRow } from "./providers/SettingsRow.tsx";
import { SettingsSection } from "./SettingsSection.tsx";
import { type RestoreActions, RestoreRow } from "./RestoreRow.tsx";

type Trouble = "export" | "copy";

/** What the section's buttons do: the main process's, or the preview's made-up ones. */
export type DataActions = RestoreActions &
  Pick<ApplyCalmBridge, "exportWorkspace" | "copyDiagnostics">;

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

/** Settings' Your data: a copy of the workspace, and the diagnostics for a problem report. */
export function DataSettings({ actions }: { readonly actions: DataActions }) {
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
  const onCopy = async () => {
    setTrouble(undefined);
    setCopied(false);
    try {
      await actions.copyDiagnostics();
      setCopied(true);
    } catch {
      setTrouble("copy");
    }
  };
  return (
    <SettingsSection
      title={t("settings.data.title")}
      after={<DataFeedback exported={exported} copied={copied} trouble={trouble} />}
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
    </SettingsSection>
  );
}
