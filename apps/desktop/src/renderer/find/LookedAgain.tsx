// The press that looks again at every page of a search, and what came of it (ARCHITECTURE §6.6).
import { JOBS_MAX } from "@applycalm/core/job-groups";
import { Button } from "@applycalm/ui";
import { FileSearch, ListChecks, RefreshCw } from "lucide-react";
import { use } from "react";
import { useTranslation } from "react-i18next";
import { type Look, lookWorks } from "../../shared/find-jobs.ts";
import { Notice } from "../cv-import/RunNotice.tsx";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import type { SettingsState } from "../use-settings.ts";
import { FindHereContext } from "./find-here.ts";
import { newIn } from "./found-list.ts";
import { lookedAgain, missedIn, nothingNew } from "./page-list.ts";
import { SearchWays } from "./SearchWays.tsx";

interface AgainProps {
  readonly look: Pick<Look, "id" | "stage">;
  readonly className?: string;
}

export function AgainButton({ look, className = "" }: AgainProps) {
  const { t } = useTranslation();
  const here = use(FindHereContext);
  if (here === undefined) return null;
  return (
    <Button
      size="small"
      icon={RefreshCw}
      className={className}
      disabled={here.pressing || lookWorks(look)}
      onClick={() => here.lookAgain(look.id)}
    >
      {t("findAgain.press")}
    </Button>
  );
}

/** How many pages a look again did not come to, as the person took the browser or it had its jobs. */
export function PagesLeft({ look }: { readonly look: Look }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { againAt, againOf } = look;
  const after = (againOf ?? 0) - (againAt ?? 0);
  if (after <= 0) return null;
  return (
    <p className="text-small text-ink-muted">
      {t("findAgain.remaining", { count: after, n: count(after, locale) })}
    </p>
  );
}

/** How many pages could not be read. The row of each says why. */
function Missed({ look }: { readonly look: Look }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const missed = missedIn(look.pages);
  if (missed === 0) return null;
  return (
    <p className="text-small text-ink-muted">
      {t("findAgain.unread", { count: missed, n: count(missed, locale) })}
    </p>
  );
}

/** Nothing is new, with the ways on. */
function NothingNew({ look, state }: { readonly look: Look; readonly state: SettingsState }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { pages, againOf } = look;
  const missed = missedIn(pages);
  const read = Math.max(1, (againOf ?? 1) - missed);
  const n = count(read, locale);
  return (
    <Notice
      icon={FileSearch}
      iconClass="text-ink-muted"
      title={t("findJobs.state.nothingNewTitle")}
    >
      <p className="text-small text-ink-muted">
        {missed > 0
          ? t("findAgain.noneRead", { count: read, n })
          : t("findAgain.none", { count: read, n })}
      </p>
      <Missed look={look} />
      <div className="mt-2">
        <SearchWays look={look} state={state} />
      </div>
    </Notice>
  );
}

interface LookedAgainProps {
  readonly look: Look;
  readonly state: SettingsState;
  /** Brings the jobs into view. */
  readonly onSee: () => void;
}

/** What is new since the person looked last. Why a reading stopped early has a notice of its own. */
export function LookedAgain({ look, state, onSee }: LookedAgainProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  if (!lookedAgain(look)) return null;
  const { found, goesOn } = look;
  // Those of an earlier look that the person did not see yet are new to them too.
  const { count: fresh } = newIn(look);
  if (nothingNew(look)) return <NothingNew look={look} state={state} />;
  if (fresh === 0) return null;
  const n = count(fresh, locale);
  const isWhole = goesOn === null || goesOn === "seen" || goesOn === "end";
  return (
    <div data-part="looked-again" className="flex items-start justify-between gap-3">
      <div role="status" className="flex min-w-0 flex-col gap-1 text-body">
        <p>
          {found >= JOBS_MAX
            ? t("findAgain.newMost", { n })
            : isWhole
              ? t("findAgain.new", { count: fresh, n })
              : t("findAgain.newSoFar", { count: fresh, n })}
        </p>
        {goesOn === "more" ? <PagesLeft look={look} /> : null}
        <Missed look={look} />
      </div>
      <Button size="small" icon={ListChecks} onClick={onSee}>
        {t("findPages.seeJobs")}
      </Button>
    </div>
  );
}
