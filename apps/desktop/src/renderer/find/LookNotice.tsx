// What a search says in place of its list, or over it: the steps to one, how a look ended, and
// what the person can do about it.
import { Button, Icon, IconButton } from "@applycalm/ui";
import {
  CircleAlert,
  CircleStop,
  FileSearch,
  ListChecks,
  RotateCcw,
  Scale,
  UserRound,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Look, LookProblem } from "../../shared/find-jobs.ts";
import { cliOf } from "../../shared/settings.ts";
import { Notice, ProviderQuestion, RunRefused } from "../cv-import/RunNotice.tsx";
import { useImportPick } from "../cv-import/ImportAgent.tsx";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import type { SettingsState } from "../use-settings.ts";
import { PageLink } from "../workspace/PageLink.tsx";
import { addCvFrom } from "./find-route.ts";
import type { FoundList } from "./found-list.ts";
import { LookAgent } from "./LookAgent.tsx";
import { AgainButton, PagesLeft } from "./LookedAgain.tsx";
import { comparedTheirs } from "./page-list.ts";
import type { LookActions } from "./look-actions.ts";
import { NewSteps } from "./NewSteps.tsx";
import { SaveJobHere } from "./SaveJobHere.tsx";

interface NoticeProps {
  readonly look: Look;
  readonly list: FoundList;
  readonly state: SettingsState;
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
/** The ends of a web search, which SearchNotice.tsx says. */
const OF_SEARCH = ["noPages", "noResults", "noSearch", "searchKey", "offline"] as const;
const isOfSearch = (problem: LookProblem): problem is (typeof OF_SEARCH)[number] =>
  OF_SEARCH.some((each) => each === problem);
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
        <div className="mt-2 flex flex-wrap items-center gap-2 *:mt-0">
          <SaveJobHere />
          <PageLink to="workspace/new" words={t("findJobs.here.one")} />
        </div>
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
      <div className="mt-2">
        <PageLink to={addCvFrom(look.id)} words={t("findJobs.state.addCv")} />
      </div>
    </Notice>
  );
}

/** The agent would not run, with what the person can do, as the CV import says it. */
function Refused({ look, state, actions }: NoticeProps) {
  const { t } = useTranslation();
  const { settings } = state;
  const pick = useImportPick(state);
  const { problem, resetsAt } = look;
  if (problem === null || problem === "provider" || problem === "nothingNew") return null;
  if (isOwn(problem) || isOfSearch(problem)) return null;
  return (
    <RunRefused
      refused={{ reason: problem, ...(resetsAt === null ? {} : { resetsAt: new Date(resetsAt) }) }}
      cli={cliOf(settings.cliModel)}
      account={settings.agentSetup}
      again={actions.again}
      off={pick.saving}
      picker={
        // As tall as the button beside it.
        <div className="min-w-0 [&_[data-part=agent-picker]]:h-8">
          <LookAgent state={state} onPick={pick.onPick} />
        </div>
      }
      words={{
        again: t("findJobs.tryAgain"),
        usageLimit: t("findJobs.state.limit"),
        usageLimitAt: (when) => t("findJobs.state.limitAt", { when }),
        stopped: t("findJobs.state.cut"),
        kept: t("findJobs.state.kept"),
      }}
    />
  );
}

/** The jobs that wait to be compared, with the press for it. */
export function Unjudged({ list, actions }: Pick<NoticeProps, "list" | "actions">) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { unjudged } = list;
  const left = t("findJobs.state.unjudged", { count: unjudged, n: count(unjudged, locale) });
  return (
    <Notice icon={Scale} iconClass="text-ink-muted" title={left}>
      <TryAgain actions={actions} unjudged={unjudged} />
    </Notice>
  );
}

/** What stands over the list, or in its place. */
export function LookNotice(props: NoticeProps) {
  const { look, list, actions } = props;
  const { t } = useTranslation();
  const locale = useLocale();
  const { stage, problem, provider } = look;
  const { unjudged, out } = list;
  if (provider !== null)
    return (
      <ProviderQuestion
        title={t("findJobs.state.provider")}
        provider={provider.places}
        eachTime={provider.eachTime}
        confirm={actions.confirm}
      />
    );
  if (stage === "new") return <NewSteps list={look.id} />;
  if (stage === "failed" && problem !== null)
    return isOwn(problem) ? <OwnProblem {...props} problem={problem} /> : <Refused {...props} />;
  const left = t("findJobs.state.unjudged", { count: unjudged, n: count(unjudged, locale) });
  if (stage === "stopped")
    return (
      <Notice icon={CircleStop} iconClass="text-ink-muted" title={t("findJobs.state.stoppedTitle")}>
        <p className="text-small text-ink-muted">
          {unjudged > 0 ? left : t("findJobs.state.stopped")}
        </p>
        <PagesLeft look={look} />
        <div className="mt-2 flex flex-wrap gap-2 *:mt-0">
          {unjudged > 0 || (look.againOf === null && !look.follows) ? (
            <TryAgain actions={actions} unjudged={unjudged} />
          ) : null}
          {look.againOf === null && !look.follows ? null : <AgainButton look={look} />}
        </div>
      </Notice>
    );
  if (stage !== "done") return null;
  if (unjudged > 0) return <Unjudged list={list} actions={actions} />;
  // A look again says so itself, with what to do next.
  if (problem === "nothingNew" && look.againOf === null)
    return (
      <Notice
        icon={FileSearch}
        iconClass="text-ink-muted"
        title={t("findJobs.state.nothingNewTitle")}
      >
        <p className="text-small text-ink-muted">
          {comparedTheirs(look) ? t("findFollowed.allThere") : t("findJobs.state.nothingNew")}
        </p>
      </Notice>
    );
  return out.length > 0 && out.length === look.jobs.length ? (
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
      className="flex shrink-0 items-start gap-3 border-t border-line bg-raised px-4 py-3"
    >
      <Icon icon={ListChecks} className="mt-0.5 text-ink-muted" />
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
