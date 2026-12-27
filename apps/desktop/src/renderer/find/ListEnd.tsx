// How far a list was read and the way on: the line under its jobs, and the notice over them once the
// reading stopped before the list's end.
import { JOBS_MAX } from "@applycalm/core/job-groups";
import { Button } from "@applycalm/ui";
import {
  FileSearch,
  Hand,
  ListPlus,
  LogIn,
  type LucideIcon,
  MousePointerClick,
} from "lucide-react";
import { use } from "react";
import { useTranslation } from "react-i18next";
import type { Look } from "../../shared/find-jobs.ts";
import { Notice } from "../cv-import/RunNotice.tsx";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { useTabState } from "../workspace/LiveBrowser.tsx";
import { tabWithPage } from "../workspace/tab-with-page.ts";
import { FindHereContext } from "./find-here.ts";
import { FindHereStep } from "./FindHere.tsx";
import { type StoppedEarly, stoppedEarly, wayOn } from "./list-end.ts";

/** Under the jobs: whether there may be more, with the press that reads them. */
export function MoreJobs({ look }: { readonly look: Look }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const here = use(FindHereContext);
  const { jobs, onPage, leftOnPage } = look;
  const way = wayOn({ ...look, jobs: jobs.length });
  if (way === undefined) return null;
  if (way.kind === "end")
    return <p className="px-4 py-3 text-small text-ink-muted">{t("findJobs.look.listEnds")}</p>;
  const left = way.kind === "rest" ? way.next : undefined;
  const press =
    left === undefined
      ? t("findJobs.look.readOn", { max: count(JOBS_MAX, locale) })
      : t("findJobs.look.readMore", { count: left, n: count(left, locale) });
  const says =
    left === undefined
      ? t("findJobs.look.mayGoOn")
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
};

/** Why the reading stopped before the end of the list, and how the person has it go on. */
export function ListStopped({ look }: { readonly look: Look }) {
  const { t } = useTranslation();
  // The browser says itself when it does not answer.
  const state = tabWithPage(useTabState(window.reportError));
  const why = stoppedEarly(look);
  if (why === undefined) return null;
  const words = {
    byHand: [t("findJobs.state.byHandTitle"), t("findJobs.state.byHand")],
    taken: [t("findJobs.state.takenTitle"), t("findJobs.state.taken")],
    away: [t("findJobs.state.awayTitle"), t("findJobs.state.away")],
    signIn: [t("findJobs.state.signInTitle"), t("findJobs.state.signIn")],
  } as const;
  const [title, says] = words[why];
  return (
    <Notice icon={ICONS[why]} iconClass="text-ink-muted" title={title}>
      <p className="text-small text-ink-muted">{says}</p>
      <div className="w-fit">
        <FindHereStep state={state} list={look.id} />
      </div>
    </Notice>
  );
}
