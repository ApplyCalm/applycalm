import { ChevronRight, X } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Icon, IconButton, NavigationList, PageWindow } from "@applycalm/ui";
import { ErrorNotice } from "../frame/ErrorNotice.tsx";
import { useFrameData } from "../frame/frame-data.ts";
import { KeptWorkspaceNotice } from "../frame/KeptWorkspaceNotice.tsx";
import { JobLinkNotice } from "../frame/JobLinkNotice.tsx";
import { ReportDialog } from "../report/ReportDialog.tsx";
import { type Section, sectionItems } from "./sections.ts";

interface SettingsWindowProps {
  /** The preview route, so a test can wait for the page it opened. */
  readonly route: string;
  readonly section: Section;
  /** Where a settings file the app could not read was kept, when that happened at start. */
  readonly setAside: string | undefined;
  /** Goes back to the page that opened Settings. */
  readonly onClose: () => void;
  readonly children: ReactNode;
}

/** Says that the settings were reset, and where the file that could not be read is kept. */
function SetAsideNotice({ file }: { readonly file: string }) {
  const { t } = useTranslation();
  return (
    <p role="status" className="flex flex-wrap gap-1 px-4 text-small text-ink-muted">
      {t("settings.setAside")}
      <bdi dir="ltr">{file}</bdi>
    </p>
  );
}

/**
 * Settings as T3 Code draws them: a window over the dimmed app, with the list of sections at the
 * start, and the section's name, its Close and its content beside it (DESIGN.md, Settings). An
 * error nothing caught, a damaged workspace that ApplyCalm keeps and a job's link that waits show
 * above them, where the frame shows them beside its sidebar.
 */
export function SettingsWindow(props: SettingsWindowProps) {
  const { route, section, setAside, onClose, children } = props;
  const { t } = useTranslation();
  const { base, errors, keptWorkspace, jobLink } = useFrameData();
  const items = sectionItems(t, base);
  const name = items.find((item) => item.id === section)?.name ?? "";
  return (
    <PageWindow label={t("frame.settings")} screen={route} onClose={onClose}>
      <div className="flex min-h-0 flex-1">
        <div className="flex w-sidebar shrink-0 flex-col border-e border-line bg-sunken pt-2">
          <NavigationList navigation={{ name: t("settings.sections"), items, current: section }} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          {errors === undefined ? null : <ErrorNotice {...errors} />}
          {keptWorkspace === undefined ? null : (
            <KeptWorkspaceNotice {...keptWorkspace} onData={section === "data"} />
          )}
          {jobLink === undefined ? null : <JobLinkNotice {...jobLink} />}
          <div className="flex h-12 shrink-0 items-center gap-3 border-b border-line ps-6 pe-2">
            <p className="flex min-w-0 flex-1 items-center gap-1.5 text-body">
              <span className="text-ink-muted">{t("frame.settings")}</span>
              <Icon icon={ChevronRight} pointing className="text-ink-muted" />
              <span className="truncate font-medium text-ink">{name}</span>
            </p>
            <IconButton icon={X} name={t("settings.close")} onClick={onClose} />
          </div>
          {/* Positioned, so the choices' hidden labels and inputs scroll with their rows. Usage changes
              its height with each choice, so there the scroll bar has a place of its own. */}
          <div
            className={`relative min-h-0 flex-1 overflow-y-auto ${section === "usage" ? "[scrollbar-gutter:stable]" : ""}`}
          >
            <div
              data-section={section}
              className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-6 pt-6 pb-12"
            >
              {setAside === undefined ? null : <SetAsideNotice file={setAside} />}
              {children}
            </div>
          </div>
        </div>
      </div>
      {/* In the window's own tree, so a press or Escape in the dialog leaves Settings open. */}
      <ReportDialog />
    </PageWindow>
  );
}
