// What the agent pane shows of an application the app could not read yet.
import { SidebarButton } from "@applycalm/ui";
import { type ReactNode, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { hasDropped, onDropped } from "./dropped-pictures.ts";

export function UnopenedJob({ id, retry }: { readonly id: string; readonly retry: ReactNode }) {
  const { t } = useTranslation();
  const pending = useSyncExternalStore(onDropped, () => hasDropped(id));
  if (!retry) return <div className="flex-1" />;
  return (
    <>
      <header className="flex items-center gap-2 border-b border-line px-4 pt-3 pb-4">
        <SidebarButton />
        <h1 className="flex-1 text-title leading-snug font-semibold">{t("frame.workspace")}</h1>
        {retry}
      </header>
      <div role="alert" className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-4">
        <p className="text-body text-danger">{t("workspace.readFailed")}</p>
        {pending ? <p className="text-small text-ink-muted">{t("workspace.pendingDrop")}</p> : null}
      </div>
    </>
  );
}
