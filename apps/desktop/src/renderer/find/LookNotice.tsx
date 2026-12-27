// What a search says in place of its list, or over it: the steps to one, how a look ended, and
// what the person can do about it.
import { Button, Icon, IconButton } from "@applycalm/ui";
import {
  CircleAlert,
  CircleStop,
  FileSearch,
  Globe,
  ListChecks,
  RotateCcw,
  Scale,
  SearchCheck,
  UserRound,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Look, LookProblem } from "../../shared/find-jobs.ts";
import { cliOf, type Settings } from "../../shared/settings.ts";
import { Notice, ProviderQuestion, RunRefused } from "../cv-import/RunNotice.tsx";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { PageLink } from "../workspace/PageLink.tsx";
import type { FoundList } from "./found-list.ts";
import type { LookActions } from "./look-actions.ts";

/** The way to a list, before any page is read. */
export function NewSteps() {
  const { t } = useTranslation();
  const steps = [
    { icon: Globe, text: t("findJobs.state.newSite") },
    { icon: ListChecks, text: t("findJobs.state.newList") },
    { icon: SearchCheck, text: t("findJobs.state.newPress") },
  ];
  return (
    <section aria-labelledby="find-steps" className="flex flex-col gap-4">
      <h2 id="find-steps" className="text-heading font-medium">
        {t("findJobs.state.newTitle")}
      </h2>
      <ol className="flex flex-col gap-3 text-body">
        {steps.map(({ icon, text }) => (
          <li key={text} className="flex items-start gap-3">
            <Icon icon={icon} className="mt-0.5 text-ink-muted" />
            <span className="min-w-0 flex-1">{text}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

interface NoticeProps {
  readonly look: Look;
  readonly list: FoundList;
  readonly settings: Settings;
  readonly actions: LookActions;
}

function TryAgain({ actions, unjudged }: { readonly actions: LookActions; unjudged: number }) {
  const { t } = useTranslation();
  return (
    <Button
      size="small"
      icon={unjudged > 0 ? Scale : RotateCcw}
      className="mt-2 w-fit"
      onClick={actions.again}
    >
      {unjudged > 0 ? t("findJobs.state.compare") : t("findJobs.tryAgain")}
    </Button>
  );
}

type Own = Extract<LookProblem, "noList" | "noAnswer" | "noProfile">;
const isOwn = (problem: LookProblem): problem is Own =>
  problem === "noList" || problem === "noAnswer" || problem === "noProfile";

/** A look that ended with less than the person asked for, for a reason of the look's own. */
function OwnProblem({ look, problem, actions, list }: NoticeProps & { readonly problem: Own }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { unlinked } = look;
  const again = <TryAgain actions={actions} unjudged={list.unjudged} />;
  if (problem === "noList" && unlinked > 0)
    return (
      <Notice icon={FileSearch} iconClass="text-ink-muted" title={t("findJobs.state.noLinksTitle")}>
        <p className="text-small text-ink-muted">
          {t("findJobs.state.noLinks", { count: unlinked, n: count(unlinked, locale) })}
        </p>
      </Notice>
    );
  if (problem === "noList")
    return (
      <Notice icon={FileSearch} iconClass="text-ink-muted" title={t("findJobs.state.noListTitle")}>
        <p className="text-small text-ink-muted">{t("findJobs.state.noList")}</p>
        {again}
      </Notice>
    );
  if (problem === "noAnswer")
    return (
      <Notice
        icon={CircleAlert}
        iconClass="text-attention"
        title={t("findJobs.state.noAnswerTitle")}
      >
        <p className="text-small text-ink-muted">{t("findJobs.state.noAnswer")}</p>
        {again}
      </Notice>
    );
  return (
    <Notice icon={UserRound} iconClass="text-attention" title={t("findJobs.state.noProfileTitle")}>
      <p className="text-small text-ink-muted">{t("findJobs.state.noProfile")}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2 *:mt-0">
        <PageLink to="cv/import" words={t("findJobs.state.addCv")} />
        {again}
      </div>
    </Notice>
  );
}

/** The agent would not run, with what the person can do, as the CV import says it. */
function Refused({ look, settings, actions }: NoticeProps) {
  const { t } = useTranslation();
  const { problem, resetsAt } = look;
  if (problem === null || problem === "provider" || problem === "nothingNew" || isOwn(problem))
    return null;
  return (
    <RunRefused
      refused={{ reason: problem, ...(resetsAt === null ? {} : { resetsAt: new Date(resetsAt) }) }}
      cli={cliOf(settings.cliModel)}
      account={settings.agentSetup}
      again={actions.again}
      words={{
        again: t("findJobs.tryAgain"),
        usageLimit: t("findJobs.state.limit"),
        usageLimitAt: (when) => t("findJobs.state.limitAt", { when }),
        stopped: t("findJobs.state.cut"),
      }}
    />
  );
}

/** What stands over the list, or in its place. */
export function LookNotice(props: NoticeProps) {
  const { look, list, actions } = props;
  const { t } = useTranslation();
  const locale = useLocale();
  const { stage, problem, provider } = look;
  const { unjudged, good, look: worth, out } = list;
  if (provider !== null)
    return (
      <ProviderQuestion
        title={t("findJobs.state.provider")}
        provider={provider.places}
        eachTime={provider.eachTime}
        confirm={actions.confirm}
      />
    );
  if (stage === "new") return <NewSteps />;
  if (stage === "failed" && problem !== null)
    return isOwn(problem) ? <OwnProblem {...props} problem={problem} /> : <Refused {...props} />;
  const left = t("findJobs.state.unjudged", { count: unjudged, n: count(unjudged, locale) });
  if (stage === "stopped")
    return (
      <Notice icon={CircleStop} iconClass="text-ink-muted" title={t("findJobs.state.stoppedTitle")}>
        <p className="text-small text-ink-muted">
          {unjudged > 0 ? left : t("findJobs.state.stopped")}
        </p>
        <TryAgain actions={actions} unjudged={unjudged} />
      </Notice>
    );
  if (stage !== "done") return null;
  if (unjudged > 0)
    return (
      <Notice icon={Scale} iconClass="text-ink-muted" title={left}>
        <TryAgain actions={actions} unjudged={unjudged} />
      </Notice>
    );
  if (problem === "nothingNew")
    return (
      <Notice
        icon={FileSearch}
        iconClass="text-ink-muted"
        title={t("findJobs.state.nothingNewTitle")}
      >
        <p className="text-small text-ink-muted">{t("findJobs.state.nothingNew")}</p>
      </Notice>
    );
  return good.length + worth.length === 0 && out.length > 0 ? (
    <Notice icon={FileSearch} iconClass="text-ink-muted" title={t("findJobs.state.allOutTitle")}>
      <p className="text-small text-ink-muted">{t("findJobs.state.allOut")}</p>
    </Notice>
  ) : null;
}

/** After the yes: how many applications it made, and the way to them. */
export function Begun({ made, onDismiss }: { readonly made: number; onDismiss: () => void }) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <div
      role="status"
      data-part="begun"
      className="flex items-start gap-3 rounded-card border border-line bg-raised p-4"
    >
      <Icon icon={ListChecks} className="mt-0.5 text-success" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="text-body">
          {made === 0
            ? t("findJobs.look.inLineNone")
            : t("findJobs.look.inLine", { count: made, n: count(made, locale) })}
        </p>
        <PageLink to="applications" words={t("findJobs.look.openLine")} />
      </div>
      <IconButton icon={X} name={t("findJobs.here.dismiss")} onClick={onDismiss} />
    </div>
  );
}
