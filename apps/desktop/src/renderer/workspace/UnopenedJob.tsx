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
      {/* The end keeps the room of the side chat button, so a second click on the retry does not
          press that button once the application opens. In a narrow pane the title goes under the
          two buttons: the lines stack upwards, so the retry stays on the first. */}
      <header className="flex items-start border-b border-line ps-4 pe-14 pt-3 pb-4">
        <div className="flex h-9 items-center *:me-2">
          <SidebarButton />
        </div>
        <div className="flex min-w-0 flex-1 flex-wrap-reverse items-center justify-end gap-2">
          <h1
            title={t("frame.workspace")}
            className="min-w-0 grow truncate text-title leading-snug font-semibold"
          >
            {t("frame.workspace")}
          </h1>
          {retry}
        </div>
      </header>
      <div role="alert" className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-4">
        <p className="text-body text-danger">{t("workspace.readFailed")}</p>
        {pending ? <p className="text-small text-ink-muted">{t("workspace.pendingDrop")}</p> : null}
      </div>
    </>
  );
}
