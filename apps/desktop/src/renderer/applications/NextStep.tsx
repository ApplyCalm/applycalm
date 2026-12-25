import { useTranslation } from "react-i18next";
import { clock } from "../format.ts";
import { useLocale } from "../i18n.ts";
import type { Listed, Waiting } from "../preview/model.ts";
import { Icon } from "@applycalm/ui";
import { statusMark, statusWord } from "../workspace/words.ts";

/**
 * What a row that waits on the person asks for next, in words, so each such row says something
 * different. A row that waits on no one shows nothing (DESIGN.md, A row of the Applications list).
 */
export function NextStep({ application }: { readonly application: Listed }) {
  const { t } = useTranslation();
  const locale = useLocale();
  if (application.waiting === undefined) return null;
  // The agent can work on while its helper waits for the person's yes.
  const mark = statusMark(application.waiting === "helper" ? "needsYou" : application.status);
  const words: Record<Waiting, string> = {
    goAhead: t("waiting.goAhead"),
    savedStatus: statusWord(t, application.status),
    site: t("waiting.site"),
    portal: t("waiting.portal"),
    frameSite: t("waiting.frameSite"),
    fit: t("waiting.fit"),
    question: t("waiting.question"),
    approval: t("waiting.approval"),
    suggestion: t("waiting.suggestion"),
    cvChanges: t("waiting.cvChanges"),
    helper: t("waiting.helper"),
    page: t("waiting.page"),
    form: t("waiting.form"),
    ready: t("waiting.readySince", { time: clock(application.changed, locale) }),
  };
  return (
    <span data-next="" className="flex shrink-0 items-center gap-1 text-meta text-ink-muted">
      <Icon icon={mark.icon} className={mark.tone} />
      {words[application.waiting]}
    </span>
  );
}
