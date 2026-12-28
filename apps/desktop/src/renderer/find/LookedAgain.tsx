// The press that looks again at every page of a search, and what came of it (ARCHITECTURE §6.6).
import { JOBS_MAX } from "@applycalm/core/job-groups";
import { Button, Icon } from "@applycalm/ui";
import { CircleAlert, FileSearch, ListChecks, RefreshCw, Scale } from "lucide-react";
import { use, useId } from "react";
import { useTranslation } from "react-i18next";
import { type Look, lookWorks } from "../../shared/find-jobs.ts";
import { Notice } from "../cv-import/RunNotice.tsx";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import type { SettingsState } from "../use-settings.ts";
import { FindHereContext } from "./find-here.ts";
import { FollowedAskContext } from "./followed-ask.ts";
import { type FoundList, newIn, newLeftOut } from "./found-list.ts";
import { PageList } from "./FoundPages.tsx";
import { comparedTheirs, lookedAgain, nothingNew, readNone, roundOf } from "./page-list.ts";
import { SearchWays } from "./SearchWays.tsx";

interface AgainProps {
  readonly look: Pick<Look, "id" | "stage">;
  readonly className?: string;
}

export function AgainButton({ look, className = "" }: AgainProps) {
  const { t } = useTranslation();
  const here = use(FindHereContext);
  // The list of followed employers' jobs first asks whose to compare.
  const question = use(FollowedAskContext);
  if (here === undefined) return null;
  const comparesAlone = question?.pages === false;
  return (
    <Button
      size="small"
      icon={comparesAlone ? Scale : RefreshCw}
      className={className}
      disabled={here.pressing || lookWorks(look)}
      aria-haspopup={question && "dialog"}
      onClick={() => (question === undefined ? here.lookAgain(look.id) : question.open())}
    >
      {comparesAlone ? t("findFollowed.pressNew") : t("findAgain.press")}
    </Button>
  );
}

/** How many pages of several are left, as the look stopped before them or in the middle of one. */
export function PagesLeft({ look }: { readonly look: Look }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { remaining } = roundOf(look);
  if (remaining === 0 || (look.againOf ?? 0) < 2) return null;
  return (
    <p className="text-small text-ink-muted">
      {t("findAgain.remaining", { count: remaining, n: count(remaining, locale) })}
    </p>
  );
}

/** The pages that could not be read, each with why and what the person can do about it. */
function Missed({ look }: { readonly look: Look }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const id = useId();
  const { missed } = roundOf(look);
  if (missed.length === 0) return null;
  return (
    <section
      aria-labelledby={id}
      data-part="missed-pages"
      className="overflow-hidden rounded-card border border-line bg-raised"
    >
      <h2 id={id} className="flex items-start gap-3 px-4 pt-4 text-body font-medium">
        <Icon icon={CircleAlert} className="mt-0.5 text-attention" />
        {t("findAgain.unread", { count: missed.length, n: count(missed.length, locale) })}
      </h2>
      <PageList look={look} pages={missed} />
    </section>
  );
}

interface LookedAgainProps {
  readonly look: Look;
  readonly list: FoundList;
  readonly state: SettingsState;
  /** Brings the jobs into view. */
  readonly onSee: () => void;
}

/** Nothing is new, with the ways on. */
function NothingNew({ look, state }: Pick<LookedAgainProps, "look" | "state">) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { read } = roundOf(look);
  return (
    <Notice
      icon={FileSearch}
      iconClass="text-ink-muted"
      title={t("findJobs.state.nothingNewTitle")}
    >
      <p className="text-small text-ink-muted">
        {t("findAgain.none", { count: read, n: count(read, locale) })}
      </p>
      <div className="mt-2">
        <SearchWays look={look} state={state} />
      </div>
    </Notice>
  );
}

/** How many jobs are new, in a line with the way to them, or that none is so far. */
function News({ look, list, onSee }: Omit<LookedAgainProps, "state">) {
  const { t } = useTranslation();
  const locale = useLocale();
  // Those of an earlier look that the person did not see yet are new to them too.
  const { count: all, marked } = newIn(look);
  const out = newLeftOut(list);
  const { found } = look;
  // With no page read, the line is about the jobs of employers that joined.
  const fresh = readNone(look) ? Math.min(all, found) : all;
  const theirs = comparedTheirs(look);
  const whole = theirs || roundOf(look).whole;
  const isMost = found >= JOBS_MAX && !whole;
  const n = count(fresh, locale);
  const says =
    fresh === 0
      ? t("findAgain.noneSoFar")
      : (theirs && !marked) || readNone(look)
        ? t("findFollowed.found", { count: fresh, n })
        : whole
          ? t("findAgain.new", { count: fresh, n })
          : t("findAgain.newSoFar", { count: fresh, n });
  return (
    <div data-part="looked-again" className="flex items-center justify-between gap-3">
      <div role="status" className="flex min-w-0 flex-col gap-1 text-body">
        <p>{says}</p>
        {out === 0 ? null : (
          <p className="text-small text-ink-muted">
            {t("findAgain.newLeftOut", { count: out, n: count(out, locale) })}
          </p>
        )}
        {isMost ? (
          <>
            <p className="text-small text-ink-muted">
              {t("findAgain.newMost", { max: count(JOBS_MAX, locale) })}
            </p>
            <PagesLeft look={look} />
          </>
        ) : null}
      </div>
      {fresh === 0 ? null : (
        <Button size="small" icon={ListChecks} onClick={onSee}>
          {fresh === 1 ? t("findAgain.seeJob") : t("findPages.seeJobs")}
        </Button>
      )}
    </div>
  );
}

/**
 * What came of a look again, or of new jobs of followed employers. Why a reading stopped early has a
 * notice of its own.
 */
export function LookedAgain(props: LookedAgainProps) {
  const { look, state } = props;
  if (comparedTheirs(look)) return newIn(look).count === 0 ? null : <News {...props} />;
  if (!lookedAgain(look)) return null;
  const hasNews = !readNone(look) || look.found > 0;
  return (
    <>
      {nothingNew(look) ? <NothingNew look={look} state={state} /> : null}
      {nothingNew(look) || !hasNews ? null : <News {...props} />}
      <Missed look={look} />
    </>
  );
}
