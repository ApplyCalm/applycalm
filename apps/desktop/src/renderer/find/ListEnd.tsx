// How far a list was read and the way on: the line under its jobs, and the notice over them once the
// reading stopped before the list's end.
import { JOBS_MAX } from "@applycalm/core/job-groups";
import { Button } from "@applycalm/ui";
import {
  ExternalLink,
  FileQuestionMark,
  FileSearch,
  Hand,
  ListPlus,
  LogIn,
  type LucideIcon,
  MousePointerClick,
} from "lucide-react";
import { use } from "react";
import { useTranslation } from "react-i18next";
import { type Look, lookWorks } from "../../shared/find-jobs.ts";
import { Notice } from "../cv-import/RunNotice.tsx";
import { count, isolated } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { useTabState } from "../workspace/LiveBrowser.tsx";
import { tabWithPage } from "../workspace/tab-with-page.ts";
import { FindHereContext } from "./find-here.ts";
import { FindHereStep } from "./FindHere.tsx";
import { AgainButton, PagesLeft } from "./LookedAgain.tsx";
import { type StoppedEarly, stoppedEarly, type WayOn, wayOn } from "./list-end.ts";
import { leadsBack } from "./list-page.ts";

/** That no way on was found, and what the person can do on a site that has another. */
function AtTheEnd({ look }: { readonly look: Look }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const state = tabWithPage(useTabState(window.reportError));
  const { jobs, total, elsewhere } = look;
  const hasMore = total !== null && total > jobs.length && !elsewhere;
  return (
    <div className="flex flex-col items-start gap-1 px-4 py-3 text-small text-ink-muted">
      {hasMore ? (
        <p>
          {t("findJobs.look.siteSays", {
            total: count(total, locale),
            n: count(jobs.length, locale),
          })}
        </p>
      ) : null}
      <p>{t("findJobs.look.listEnds")}</p>
      <FindHereStep state={state} list={look.id} />
    </div>
  );
}

/** That there may be more jobs, and in which list where the search has several. */
function useMayGoOn({ pages }: Look): (kind: WayOn["kind"]) => string {
  const { t } = useTranslation();
  const last = pages.length > 1 ? pages.find((page) => page.last) : undefined;
  const page = last && isolated(last.title);
  if (page !== undefined)
    return (kind) =>
      kind === "seen" ? t("findAgain.stoppedOn", { page }) : t("findAgain.moreOn", { page });
  return (kind) => (kind === "seen" ? t("findAgain.stoppedAtSeen") : t("findJobs.look.mayGoOn"));
}

/** Under the jobs: whether there may be more, with the press that reads them. */
export function MoreJobs({ look }: { readonly look: Look }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const here = use(FindHereContext);
  const mayGoOn = useMayGoOn(look);
  const { jobs, onPage, leftOnPage } = look;
  const way = wayOn({ ...look, jobs: jobs.length });
  if (way === undefined) return null;
  if (way.kind === "end") return <AtTheEnd look={look} />;
  const left = way.kind === "rest" ? way.next : undefined;
  const press =
    left === undefined
      ? t("findJobs.look.readOn", { max: count(JOBS_MAX, locale) })
      : t("findJobs.look.readMore", { count: left, n: count(left, locale) });
  const says =
    left === undefined
      ? mayGoOn(way.kind)
      : t("findJobs.look.readSoFar", {
          n: count(onPage, locale),
          all: count(onPage + leftOnPage, locale),
        });
  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-3">
      <Button size="small" icon={ListPlus} disabled={here?.pressing} onClick={here?.more}>
        {press}
      </Button>
      <span className="text-small text-ink-muted">{says}</span>
    </div>
  );
}

const ICONS: Readonly<Record<StoppedEarly, LucideIcon>> = {
  byHand: MousePointerClick,
  taken: Hand,
  away: FileSearch,
  signIn: LogIn,
  empty: FileQuestionMark,
};

interface ListStoppedProps {
  readonly look: Look;
  readonly openPage: () => void;
}

/** What the person does next, once the reading stopped early for `why`. */
function useNextStep(look: Look, why: StoppedEarly, back: boolean): string {
  const { t } = useTranslation();
  if (lookWorks(look)) return t("findJobs.state.onceSorted");
  if (goesOnAgain(look, why)) return t("findAgain.goOn");
  if (why === "byHand") return t("findJobs.state.byHand");
  if (why === "empty") return t("findJobs.state.empty");
  if (why === "signIn") return back ? t("findJobs.state.signInOpen") : t("findJobs.state.signIn");
  return back ? t("findJobs.state.goOnOpen") : t("findJobs.state.goOn");
}

/** Whether a look again goes on once the person presses for it, as they took its browser. */
const goesOnAgain = ({ againOf }: Look, why: StoppedEarly): boolean =>
  againOf !== null && (why === "taken" || why === "away");

/** Why the reading stopped before the end of the list, and how the person has it go on. */
export function ListStopped({ look, openPage }: ListStoppedProps) {
  const why = stoppedEarly(look);
  return why === undefined ? null : <Stopped look={look} openPage={openPage} why={why} />;
}

function Stopped({ look, openPage, why }: ListStoppedProps & { readonly why: StoppedEarly }) {
  const { t } = useTranslation();
  // The browser says itself when it does not answer.
  const state = tabWithPage(useTabState(window.reportError));
  const back = leadsBack(look, state?.address);
  const says = useNextStep(look, why, back);
  const titles = {
    byHand: t("findJobs.state.byHandTitle"),
    taken: t("findJobs.state.takenTitle"),
    away: t("findJobs.state.awayTitle"),
    signIn: t("findJobs.state.signInTitle"),
    empty: t("findJobs.state.emptyTitle"),
  };
  // The next step waits until the jobs read before are sorted.
  const step = goesOnAgain(look, why) ? (
    <AgainButton look={look} className="mt-2" />
  ) : back ? (
    <Button size="small" icon={ExternalLink} className="mt-2" onClick={openPage}>
      {t("findJobs.look.page")}
    </Button>
  ) : (
    <FindHereStep state={state} list={look.id} />
  );
  return (
    <Notice
      icon={ICONS[why]}
      iconClass={why === "signIn" ? "text-ink-muted rtl:-scale-x-100" : "text-ink-muted"}
      title={titles[why]}
    >
      <p className="text-small text-ink-muted">{says}</p>
      <PagesLeft look={look} />
      {lookWorks(look) ? null : <div className="w-fit">{step}</div>}
    </Notice>
  );
}
