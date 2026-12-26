import { CircleAlert } from "lucide-react";
import { use } from "react";
import { useTranslation } from "react-i18next";
import type { ErrorsSeen } from "../../shared/errors.ts";
import { clock, count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { Button, Icon } from "@applycalm/ui";
import { ReportContext } from "../report/report-context.ts";
import { SettingsLink } from "../workspace/RunFixes.tsx";

// A path of two lines starts where the notice's words start, also in Arabic. Chromium knows
// match-parent only by its -webkit- name.
const FILE = "break-all [text-align:-webkit-match-parent]";

interface ErrorNoticeProps {
  readonly seen: ErrorsSeen;
  /** Opens the log file's folder, with the file chosen. */
  readonly showFile: (() => void) | undefined;
  readonly dismiss: (() => void) | undefined;
}

/** What happened. The person's documents left in OpenCode come first, an empty check's last. */
function useWords(seen: ErrorsSeen): { readonly title: string; readonly detail?: string } {
  const { t } = useTranslation();
  if (seen.openCodeCleanup && !seen.openCodeCheckOnly)
    return { title: t("errors.openCodeCleanup") };
  if (seen.restoreUndone) return { title: t("errors.restoreUndone") };
  if (seen.windowBack)
    return { title: t("errors.windowBack"), detail: t("errors.windowBackDetail") };
  if (seen.openCodeCheckOnly) return { title: t("errors.openCodeModelCleanup") };
  return { title: t("errors.title") };
}

/**
 * An error nothing caught in the app, above every pane, so the tab's page never covers it. The
 * app kept running, and the log file on this computer holds the details (ARCHITECTURE §9).
 */
export function ErrorNotice({ seen, showFile, dismiss }: ErrorNoticeProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const reporting = use(ReportContext);
  const { title, detail } = useWords(seen);
  // The other notices say what they mean for the person. An error of the app's own needs this.
  const general =
    !seen.openCodeCleanup && !seen.restoreUndone && !seen.windowBack && !seen.openCodeCheckOnly;
  const at = (time: string) => clock(new Date(time), locale);
  const when =
    seen.count === 1
      ? t("errors.once", { time: at(seen.last) })
      : t("errors.again", {
          first: at(seen.first),
          last: at(seen.last),
          times: count(seen.count, locale),
        });
  return (
    <div
      role="alert"
      data-part="error-notice"
      className="flex shrink-0 flex-wrap items-start gap-3 border-b border-line bg-raised px-4 py-3"
    >
      {/* Below this width the buttons go under the words, which would stand a word wide beside them. */}
      <div className="flex min-w-0 flex-1 basis-80 items-start gap-3">
        <Icon icon={CircleAlert} className="mt-0.5 text-danger" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="text-body font-medium">{title}</p>
          {detail === undefined ? null : <p className="text-body">{detail}</p>}
          {general ? <p className="text-small">{t("errors.next")}</p> : null}
          {seen.written ? (
            <p className="flex flex-wrap gap-x-1 text-small text-ink-muted">
              {when} {t("errors.logged")}
              <bdi dir="ltr" className={FILE}>
                {seen.file}
              </bdi>
            </p>
          ) : (
            <>
              <p className="text-small text-ink-muted">{when}</p>
              <p className="flex flex-wrap gap-x-1 text-small text-danger">
                {t("errors.unwritten")}
                <bdi dir="ltr" className={FILE}>
                  {seen.file}
                </bdi>
              </p>
            </>
          )}
        </div>
      </div>
      <div className="ms-auto flex flex-wrap justify-end gap-2">
        {general ? <Button onClick={reporting.start}>{t("errors.report")}</Button> : null}
        {general ? <SettingsLink size="usual" page="/data" words={t("errors.openData")} /> : null}
        {seen.written ? <Button onClick={showFile}>{t("errors.showFile")}</Button> : null}
        <Button onClick={dismiss}>{t("errors.dismiss")}</Button>
      </div>
    </div>
  );
}
