import { Clock, LoaderCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { clock } from "../format.ts";
import { useLocale } from "../i18n.ts";
import type { AgentNow, Listed, Status, Waiting } from "../preview/model.ts";
import { Icon } from "@applycalm/ui";
import { statusMark, statusWord } from "../workspace/words.ts";

// The person acts on these whatever the status: the agent can work on while its helper waits for a
// yes, and it can stop beside a form that is ready.
const NEEDS_YOU: ReadonlySet<Waiting> = new Set(["helper", "stopped", "noCv", "provider"]);

/** What the person does next, in few words, so the company beside it in the sidebar has room. */
function ShortStep({ waiting, status }: { readonly waiting: Waiting; readonly status: Status }) {
  const { t } = useTranslation();
  const words: Record<Waiting, string> = {
    savedStatus: statusWord(t, status),
    site: t("waiting.short.site"),
    portal: t("waiting.short.portal"),
    frameSite: t("waiting.short.frameSite"),
    fit: t("waiting.short.fit"),
    question: t("waiting.short.question"),
    approval: t("waiting.short.approval"),
    suggestion: t("waiting.short.suggestion"),
    cvChanges: t("waiting.short.cvChanges"),
    helper: t("waiting.short.helper"),
    goAhead: t("waiting.short.goAhead"),
    page: t("waiting.short.page"),
    form: t("waiting.short.form"),
    ready: t("waiting.short.ready"),
    stopped: t("waiting.short.stopped"),
    noCv: t("waiting.short.noCv"),
    provider: t("waiting.short.provider"),
  };
  return words[waiting];
}

const STEP = "flex shrink-0 items-center gap-1 text-meta text-ink-muted";

/** Says that the agent works on a row's application, as T3 Code's row does, or that it waits. */
export function AgentStep({ agent }: { readonly agent: AgentNow }) {
  const { t } = useTranslation();
  const works = agent === "works";
  return (
    <span
      data-agent={agent}
      title={works ? t("frame.signs.agentWorks") : undefined}
      className={STEP}
    >
      {works ? (
        <Icon icon={LoaderCircle} className="animate-spin text-link motion-reduce:animate-none" />
      ) : (
        <Icon icon={Clock} />
      )}
      {works ? t("waiting.working") : t("line.waits")}
    </span>
  );
}

/**
 * What a row that waits on the person asks for next, in words, so each such row says something
 * different. Another row says what the agent does with it, or nothing (DESIGN.md, A row of the
 * Applications list).
 */
export function NextStep({
  application,
  short = false,
}: {
  readonly application: Listed;
  /** In the sidebar, whose rows are narrow. The full words are then on hover. */
  readonly short?: boolean;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  if (application.waiting === undefined)
    return application.agent ? <AgentStep agent={application.agent} /> : null;
  const mark = statusMark(NEEDS_YOU.has(application.waiting) ? "needsYou" : application.status);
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
    stopped: t("waiting.stopped"),
    noCv: t("waiting.noCv"),
    provider: t("waiting.provider"),
    ready: t("waiting.readySince", { time: clock(application.changed, locale) }),
  };
  return (
    <span data-next="" title={short ? words[application.waiting] : undefined} className={STEP}>
      <Icon icon={mark.icon} className={mark.tone} />
      {short ? (
        <ShortStep waiting={application.waiting} status={application.status} />
      ) : (
        words[application.waiting]
      )}
    </span>
  );
}
