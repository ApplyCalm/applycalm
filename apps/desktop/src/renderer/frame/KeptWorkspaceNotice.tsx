import { Button, FilePath, Icon } from "@applycalm/ui";
import { FolderArchive } from "lucide-react";
import { useTranslation } from "react-i18next";
import { SettingsLink } from "../workspace/RunFixes.tsx";
import type { ShownKeptWorkspace } from "./frame-data.ts";

interface KeptNoticeProps extends ShownKeptWorkspace {
  /** It stands on the page of Settings that its button opens. */
  readonly onData?: boolean;
}

/** The place of the kept workspace, which the person finds by hand where no program opens a folder. */
export function KeptFolder({ folder }: Pick<ShownKeptWorkspace, "folder">) {
  return (
    <p className="text-small text-ink-muted [text-align:-webkit-match-parent]" dir="ltr">
      <FilePath path={folder} />
    </p>
  );
}

/**
 * Says where the damaged workspace is that an empty one took the place of, from the start after it
 * until the person puts the notice away (ARCHITECTURE §9).
 */
export function KeptWorkspaceNotice({ folder, seen, show, dismiss, onData }: KeptNoticeProps) {
  const { t } = useTranslation();
  if (seen) return null;
  return (
    <div
      role="status"
      data-part="kept-workspace"
      className="flex shrink-0 flex-wrap items-start gap-3 border-b border-line bg-raised px-4 py-3"
    >
      {/* As in the error notice, the buttons go under the words where they have no room beside them. */}
      <div className="flex min-w-0 flex-1 basis-80 items-start gap-3">
        <Icon icon={FolderArchive} className="mt-0.5 text-link" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="text-body font-medium">{t("keptWorkspace.title")}</p>
          <p className="text-small">{t("keptWorkspace.about")}</p>
          <KeptFolder folder={folder} />
          <p className="text-small">{t("keptWorkspace.restore")}</p>
        </div>
      </div>
      <div className="ms-auto flex flex-wrap justify-end gap-2">
        <Button onClick={show}>{t("keptWorkspace.show")}</Button>
        {onData ? null : <SettingsLink size="usual" page="/data" words={t("errors.openData")} />}
        <Button onClick={dismiss}>{t("errors.dismiss")}</Button>
      </div>
    </div>
  );
}
