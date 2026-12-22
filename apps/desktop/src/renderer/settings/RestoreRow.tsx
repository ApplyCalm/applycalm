import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, ConfirmDialog, FilePath } from "@applycalm/ui";
import type { BackupChoice, BackupTrouble } from "../../shared/backup.ts";
import type { ApplyCalmBridge } from "../../shared/bridge.ts";
import { count, dayAndClock } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { SettingsRow } from "./providers/SettingsRow.tsx";

export type RestoreActions = Pick<ApplyCalmBridge, "chooseBackup" | "restoreBackup">;

type Ready = Extract<BackupChoice, { kind: "ready" }>;

/** What the row is at: nothing, the chooser open, the copy on its way, or why it went no further. */
type Stage = "idle" | "choosing" | "copying" | "failed" | BackupTrouble;

const busy = (stage: Stage) => stage === "choosing" || stage === "copying";

function RestoreNote({ stage }: { readonly stage: Stage }) {
  const { t } = useTranslation();
  if (stage === "idle" || stage === "choosing") return null;
  if (stage === "copying")
    return (
      <p role="status" className="text-small text-ink-muted">
        {t("settings.data.restoring")}
      </p>
    );
  const why = {
    failed: t("settings.data.restoreFailed"),
    notWorkspace: t("settings.data.restoreRefused.notWorkspace"),
    damaged: t("settings.data.restoreRefused.damaged"),
    otherVersion: t("settings.data.restoreRefused.otherVersion"),
    inUse: t("settings.data.restoreRefused.inUse"),
  };
  return (
    <p role="alert" className="text-small text-danger">
      {why[stage]}
    </p>
  );
}

function Folder({ says, path }: { readonly says: string; readonly path: string }): ReactNode {
  return (
    <div className="flex flex-col gap-1">
      <p>{says}</p>
      <p dir="ltr" className="rounded-control bg-sunken px-3 py-2 text-small">
        <FilePath path={path} />
      </p>
    </div>
  );
}

/** What the person reads before they say yes: the copy, what it holds and what will happen. */
function Facts({ ready }: { readonly ready: Ready }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const applications = count(ready.applications, locale);
  const missing = count(ready.missing, locale);
  const when = ready.made === null ? null : dayAndClock(new Date(ready.made), locale);
  return (
    <>
      <Folder says={t("settings.data.restoreFrom")} path={ready.folder} />
      {when === null ? null : <p>{t("settings.data.restoreMade", { when })}</p>}
      <p>{t("settings.data.restoreHolds", { applications })}</p>
      {ready.missing === 0 ? null : <p>{t("settings.data.restoreMissing", { missing })}</p>}
      <p>{t("settings.data.restoreReplaces")}</p>
      <Folder says={t("settings.data.restoreAside")} path={ready.aside} />
      <p>{t("settings.data.restoreStops")}</p>
    </>
  );
}

/** Settings' way back from an export: a folder, what it holds and what will happen, then a yes. */
export function RestoreRow({ actions }: { readonly actions: RestoreActions }) {
  const { t } = useTranslation();
  const [stage, setStage] = useState<Stage>("idle");
  const [ready, setReady] = useState<Ready | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const choose = async () => {
    setStage("choosing");
    try {
      const choice = await actions.chooseBackup();
      setStage(choice.kind === "refused" ? choice.reason : "idle");
      if (choice.kind !== "ready") return;
      setReady(choice);
      setOpen(true);
    } catch {
      setStage("failed");
    }
  };
  const restore = async () => {
    setOpen(false);
    setStage("copying");
    // The app restarts once this ends well, so the note stays until it does.
    await actions.restoreBackup().catch(() => setStage("failed"));
  };
  return (
    <SettingsRow
      heading="h3"
      title={t("settings.data.restoreTitle")}
      description={t("settings.data.restoreDescription")}
      control={
        <Button size="small" disabled={busy(stage)} onClick={() => void choose()}>
          {t("settings.data.restore")}
        </Button>
      }
    >
      <RestoreNote stage={stage} />
      {ready === undefined ? null : (
        <ConfirmDialog
          open={open}
          onOpenChange={setOpen}
          title={t("settings.data.restoreAsk")}
          confirm={t("settings.data.restoreConfirm")}
          confirmKind="main"
          cancel={t("settings.data.restoreCancel")}
          onConfirm={() => void restore()}
        >
          <Facts ready={ready} />
        </ConfirmDialog>
      )}
    </SettingsRow>
  );
}
