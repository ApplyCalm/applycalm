// The searches the person made for jobs, and the employers they follow, under the box of Find jobs.
import { Button, FOCUS, Icon, IconButton } from "@applycalm/ui";
import {
  ChevronRight,
  CircleAlert,
  CircleStop,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  Scale,
  Trash2,
} from "lucide-react";
import { type ReactNode, use, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ListedLook } from "../../shared/find-jobs.ts";
import type { Settings } from "../../shared/settings.ts";
import { EMPLOYERS_ROUTE, useFollowed } from "../employers/use-followed.ts";
import { count, isolated } from "../format.ts";
import { useFrameData } from "../frame/frame-data.ts";
import { PageAddressContext } from "../frame/page-address.ts";
import { useSearchActions } from "../frame/SearchActions.tsx";
import { looksNow } from "../frame/visits.ts";
import { useLocale } from "../i18n.ts";
import { latestMoves } from "../latest.ts";
import { whenWords } from "../when-words.ts";
import { FindHereContext } from "./find-here.ts";
import { lookHash } from "./find-route.ts";
import { asksWhose, type TheirList, waitingJobs, waitingOf } from "./followed-ask.ts";
import { FollowedDialog } from "./FollowedDialog.tsx";
import { Turning } from "./Turning.tsx";
import { useLooks } from "./use-looks.ts";

interface RowProps {
  readonly href: string;
  readonly name: string;
  readonly about: ReactNode;
  readonly end?: ReactNode;
  /** A button of the row's own, beside the link the rest of it is. */
  readonly button?: ReactNode;
}

function Row({ href, name, about, end, button }: RowProps) {
  return (
    <li className="flex flex-wrap items-center border-t border-line first:border-t-0">
      <a
        href={href}
        className={`flex min-w-60 flex-1 items-center gap-3 px-4 py-3 hover:bg-lit ${FOCUS}`}
      >
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span dir="auto" className="text-body font-medium wrap-anywhere">
            {name}
          </span>
          <span className="text-small text-ink-muted empty:hidden">{about}</span>
        </span>
        {end === undefined ? null : (
          <span className="shrink-0 text-small text-ink-muted">{end}</span>
        )}
        <Icon icon={ChevronRight} pointing className="text-ink-muted" />
      </a>
      {button}
    </li>
  );
}

/** What a look does or where it was, and first that it stopped early or needs the person's yes. */
function About({ look }: { readonly look: ListedLook }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const frame = useFrameData();
  const here = use(FindHereContext);
  const { id, now, site, lookedAt, pages, read, missed, early, follows } = look;
  const needsYes = { icon: CircleAlert, tone: "text-attention", words: t("findJobs.needsYes") };
  const cut = { icon: CircleStop, tone: "text-ink-muted", words: t("findJobs.cutShort") };
  const works = here?.again === id || looksNow(look);
  const opens = here?.again === id ? t("findAgain.opening") : t("findJobs.atWork");
  const mark = works
    ? { icon: undefined, tone: "", words: opens }
    : now === "asks" || here?.asks?.search === id
      ? needsYes
      : missed > 0
        ? {
            ...needsYes,
            words: t("findAgain.needsLook", { count: missed, n: count(missed, locale) }),
          }
        : now === "cut" || early
          ? cut
          : undefined;
  const { when } = lookedAt === null ? {} : whenWords(t, new Date(lookedAt), frame.now, locale);
  const none =
    pages === 0
      ? t("findJobs.notYet")
      : t("findPages.toLookAt", { count: pages, n: count(pages, locale) });
  const looked =
    follows && site === null && when !== undefined
      ? t("findFollowed.looked", { when })
      : site === null || when === undefined
        ? none
        : read > 1
          ? t("findAgain.pagesLooked", { count: read, n: count(read, locale), when })
          : t("findJobs.looked", { site: isolated(site), when });
  if (mark === undefined) return looked;
  return (
    <span className="flex items-center gap-1.5">
      {mark.icon === undefined ? <Turning /> : <Icon icon={mark.icon} className={mark.tone} />}
      {works ? mark.words : [mark.words, looked].join(" · ")}
    </span>
  );
}

interface LookRowProps {
  readonly look: ListedLook;
  /** How many new jobs of followed employers wait, or undefined while they are not read. */
  readonly waiting: number | undefined;
  /** Asks whose new jobs to compare, for the list of theirs. */
  readonly onCompare: (list: TheirList) => void;
  /** Opens the page its list was read from, beside the list. */
  readonly onOpen: (search: string) => void;
  /** Asks whether to remove the search, and hears the button that asked. */
  readonly onRemove: (look: ListedLook, anchor: HTMLElement) => void;
}

/** How many jobs a search has, after those the person has not seen. */
function JobCount({ look: { jobs, fresh } }: Pick<LookRowProps, "look">) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <span className="flex items-center gap-2">
      {fresh === 0 ? null : (
        <span className="rounded-chip bg-lit px-1.5 py-0.5 text-meta font-medium text-link">
          {t("findAgain.waiting", { count: fresh, n: count(fresh, locale) })}
        </span>
      )}
      {t("findJobs.jobs", { count: jobs, n: count(jobs, locale) })}
    </span>
  );
}

/**
 * Looks again at the pages of a search, or opens its page where none can be looked at again. The list
 * of followed employers' jobs first asks the same as its own button does.
 */
function RowPress({
  look,
  waiting,
  onCompare,
  onOpen,
}: Pick<LookRowProps, "look" | "waiting" | "onCompare" | "onOpen">) {
  const { t } = useTranslation();
  const here = use(FindHereContext);
  const { id, name, site, read, follows } = look;
  // The row of the employers has the press that compares their new jobs.
  if (looksNow(look) || (follows && read === 0)) return null;
  const asks = asksWhose({ follows, pages: read > 0 }, waiting);
  if (read > 0 && here !== undefined)
    return (
      <Button
        size="small"
        icon={RefreshCw}
        aria-label={t("findAgain.pressNamed", { name: isolated(name) })}
        disabled={here.pressing}
        aria-haspopup={asks ? "dialog" : undefined}
        onClick={() => (asks ? onCompare({ id, pages: true }) : here.lookAgain(id))}
      >
        {t("findAgain.press")}
      </Button>
    );
  return site === null ? null : (
    <Button
      size="small"
      icon={ExternalLink}
      aria-label={t("findJobs.pageOf", { name: isolated(name) })}
      onClick={() => onOpen(id)}
    >
      {t("findJobs.look.page")}
    </Button>
  );
}

function LookRow({ look, onRemove, ...press }: LookRowProps) {
  const { t } = useTranslation();
  const { id, name, jobs } = look;
  return (
    <Row
      href={lookHash(id)}
      name={name}
      about={<About look={look} />}
      end={jobs === 0 ? undefined : <JobCount look={look} />}
      button={
        <div className="flex items-center gap-1 px-4 py-2">
          <RowPress look={look} {...press} />
          <IconButton
            icon={Trash2}
            name={t("findJobs.removeSearch", { name: isolated(name) })}
            aria-haspopup="dialog"
            onClick={(event) => onRemove(look, event.currentTarget)}
          />
        </div>
      }
    />
  );
}

type EmployersRowProps = ReturnType<typeof useFollowed> & { readonly onCompare: () => void };

/** How many employers the person follows and how many of their jobs are new, once that was read. */
function EmployersAbout({ followed }: Pick<EmployersRowProps, "followed">) {
  const { t } = useTranslation();
  const locale = useLocale();
  if (followed === undefined) return null;
  if ("failed" in followed)
    return (
      <span role="alert" className="text-danger">
        {t("employers.readFailed")}
      </span>
    );
  const many = followed.employers.length;
  if (many === 0) return t("findJobs.noEmployers");
  const waiting = waitingOf(followed.employers);
  const employers = t("findJobs.employers", { count: many, n: count(many, locale) });
  const wait =
    waiting === 0
      ? t("findFollowed.noneWait")
      : t("findFollowed.toCompare", { count: waiting, n: count(waiting, locale) });
  return [employers, wait].join(" · ");
}

/** The employers the person follows, and the press that compares their new jobs. */
function EmployersRow({ followed, again, onCompare }: EmployersRowProps) {
  const { t } = useTranslation();
  const failed = followed !== undefined && "failed" in followed;
  const press = failed ? (
    <Button size="small" icon={RotateCcw} onClick={() => void again()}>
      {t("findJobs.tryAgain")}
    </Button>
  ) : (waitingJobs(followed) ?? 0) === 0 ? undefined : (
    <Button size="small" icon={Scale} aria-haspopup="dialog" onClick={onCompare}>
      {t("findFollowed.press")}
    </Button>
  );
  return (
    <Row
      href={`#${EMPLOYERS_ROUTE}`}
      name={t("employers.title")}
      about={<EmployersAbout followed={followed} />}
      button={press && <div className="px-4 py-2">{press}</div>}
    />
  );
}

/** Opens the page a list was read from, and the list beside it. */
function useListPage() {
  const address = use(PageAddressContext);
  const [failed, setFailed] = useState(false);
  const [moves] = useState(latestMoves);
  // They can be back on this page by the time a page opens that they left waiting.
  useEffect(() => () => moves.shown(), [moves]);
  const open = (search: string) => {
    setFailed(false);
    const leads = moves.begin();
    const from = address.current();
    const opens = async () => {
      const opened = await window.applycalm.openLookJob({ search, job: null, place: null });
      // They went on to another page meanwhile, or opened another list.
      if (!leads() || address.current() !== from) return;
      if (opened) address.go(lookHash(search));
      setFailed(!opened);
    };
    opens().catch((error: unknown) => {
      window.reportError(error);
      if (leads()) setFailed(true);
    });
  };
  return { failed, open };
}

export function SavedLooks({ settings }: { readonly settings: Settings }) {
  const { t } = useTranslation();
  const { now, again } = useLooks();
  const { failed, open } = useListPage();
  const employers = useFollowed();
  const [compares, setCompares] = useState<{ readonly list?: TheirList }>();
  // The question of its folder's menu in the sidebar.
  const { ask, dialog } = useSearchActions(settings);
  const remove = ({ id, name, jobs }: ListedLook, anchor: HTMLElement) =>
    ask({ kind: "remove", search: { id, name, jobs }, anchor });
  const looks = now !== undefined && "value" in now ? now.value : [];
  return (
    <section aria-labelledby="find-searches" className="flex flex-col gap-3">
      <h2 id="find-searches" className="text-heading font-medium">
        {t("findJobs.searches")}
      </h2>
      {now !== undefined && "failed" in now ? (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          <p className="text-body text-danger">{t("findJobs.searchesFailed")}</p>
          <Button size="small" icon={RotateCcw} onClick={again}>
            {t("findJobs.tryAgain")}
          </Button>
        </div>
      ) : null}
      {failed ? (
        <p role="alert" className="text-body text-danger">
          {t("findJobs.look.openFailed")}
        </p>
      ) : null}
      <ul className="overflow-hidden rounded-card border border-line bg-raised">
        {looks.map((look) => (
          <LookRow
            key={look.id}
            look={look}
            waiting={waitingJobs(employers.followed)}
            onCompare={(list) => setCompares({ list })}
            onOpen={open}
            onRemove={remove}
          />
        ))}
        <EmployersRow {...employers} onCompare={() => setCompares({})} />
      </ul>
      {dialog}
      {compares === undefined ? null : (
        <FollowedDialog
          list={compares.list}
          agent={settings}
          onClose={() => setCompares(undefined)}
        />
      )}
    </section>
  );
}
