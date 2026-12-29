// The top of a search's pane: its name, what is being read, and the chips that sort its list.
import { JOBS_MAX } from "@applycalm/core/job-groups";
import {
  Button,
  CutText,
  FOCUS,
  Icon,
  IconButton,
  SearchPicker,
  SidebarButton,
} from "@applycalm/ui";
import type { TFunction } from "i18next";
import { ArrowLeft, Ellipsis, ExternalLink, Plus, Square } from "lucide-react";
import { type ReactNode, use } from "react";
import { useTranslation } from "react-i18next";
import { type Look, lookWorks, WISH_MAX, WISHES_MAX } from "../../shared/find-jobs.ts";
import { count, isolated, type Locale } from "../format.ts";
import { useFrameData } from "../frame/frame-data.ts";
import { RowMenuContext } from "../frame/row-menu.ts";
import { searchMenuId } from "../frame/SearchActions.tsx";
import { useLocale } from "../i18n.ts";
import { pickerWords } from "../picker-words.ts";
import { whenWords } from "../when-words.ts";
import { FILLED } from "../workspace/composer-look.ts";
import { useTabState } from "../workspace/LiveBrowser.tsx";
import { ADD_CHIP, ADD_ITEM, Chip, Chips } from "./Chips.tsx";
import { FindHereContext } from "./find-here.ts";
import { FIND_ROUTE } from "./find-route.ts";
import type { Chip as Used, FoundList, Offer } from "./found-list.ts";
import { stoppedEarly, wayOn } from "./list-end.ts";
import { offersPage } from "./list-page.ts";
import { canLookAgain, rowsHavePage } from "./page-list.ts";
import { Turning } from "./Turning.tsx";
import type { LookActions } from "./look-actions.ts";
import { AgainButton } from "./LookedAgain.tsx";

interface ListHeaderProps {
  readonly title: string;
  /** The search whose menu it has, once there is one. */
  readonly search?: string;
  readonly end?: ReactNode;
}

/** The name of the search under the way back to Find jobs, as an application names its search. */
export function ListHeader({ title, search, end }: ListHeaderProps) {
  const { t } = useTranslation();
  const menu = use(RowMenuContext);
  return (
    <header className="flex shrink-0 flex-col gap-1 px-4 pt-3">
      <div className="flex min-h-8 items-center gap-2">
        <SidebarButton />
        <a
          href={`#${FIND_ROUTE}`}
          className={`-ms-1 me-auto inline-flex h-6 items-center gap-1 rounded-control px-1 text-small text-ink-muted hover:text-ink ${FOCUS}`}
        >
          <Icon icon={ArrowLeft} pointing />
          {t("findJobs.title")}
        </a>
        {end}
        {search === undefined || menu === undefined ? null : (
          <IconButton
            name={t("searches.actions", { name: title })}
            icon={Ellipsis}
            aria-haspopup="dialog"
            onClick={(event) => menu(searchMenuId(search), event.currentTarget)}
          />
        )}
      </div>
      <h1 className="flex text-title leading-snug font-semibold">
        <CutText text={title} title={title} className="min-w-0" />
      </h1>
    </header>
  );
}

interface Read {
  readonly locale: Locale;
  readonly now: Date;
}

/** What the look does now, or what it read, in a line under its name. */
function statusWords(t: TFunction, look: Look, unjudged: number, { locale, now }: Read) {
  const { stage, site: host, elsewhere, jobs, total, goesOn, pagesRead } = look;
  const { againAt, againOf, lookedAt, follows } = look;
  if (stage === "searching") return t("findPages.searching");
  if (stage === "judging")
    return t("findJobs.look.judging", { count: unjudged, n: count(unjudged, locale) });
  const n = count(jobs.length, locale);
  const looked = lookedAt === null ? undefined : whenWords(t, new Date(lookedAt), now, locale).when;
  // A list with no page read has its jobs from the employers' own lists.
  if (host === null)
    return follows && looked !== undefined
      ? t("findAgain.jobsLooked", { count: jobs.length, n, when: looked })
      : undefined;
  const site = isolated(host);
  if (stage === "reading" && againAt !== null && againOf !== null && (goesOn ?? "more") === "more")
    return againOf === 1
      ? t("findAgain.lookingAt", { site })
      : t("findAgain.lookingPage", { at: count(againAt, locale), of: count(againOf, locale) });
  if (stage === "reading" && goesOn === null) return t("findJobs.look.reading", { site });
  if (stage === "reading" && goesOn !== "more") return t("findJobs.look.readingLast", { site });
  if (stage === "reading")
    return pagesRead > 1
      ? t("findJobs.look.readingNext", { site })
      : t("findJobs.look.readingMore", { site });
  if (jobs.length === 0) return site;
  const read = jobs.length;
  if (elsewhere && looked !== undefined)
    return t("findAgain.jobsLooked", { count: read, n, when: looked });
  return total === null || total <= read
    ? t("findJobs.look.read", { count: read, n, site })
    : t("findJobs.look.readOf", { count: read, n, site, total: count(total, locale) });
}

function chipName(t: TFunction, chip: Used): string {
  if ("wish" in chip) return chip.wish;
  const label = isolated(chip.label);
  if (chip.keep === "only") return t("findJobs.look.only", { label });
  return chip.keep === "plus"
    ? t("findJobs.look.plus", { label })
    : t("findJobs.look.out", { label });
}

/** What a pick does to the list, beside how many jobs that is about. Its chip then says how the list is. */
function offerName(t: TFunction, offer: Offer): string {
  if ("wish" in offer) return offer.wish;
  const label = isolated(offer.label);
  if (offer.keep === "out") return t("findJobs.look.hideAll", { label });
  return offer.keep === "plus"
    ? t("findJobs.look.hideMust", { label })
    : t("findJobs.look.only", { label });
}

/** The dashed button with what the list can be sorted by, all of it saved facts. */
function FilterPicker({
  offers,
  onPick,
  onAdd,
}: {
  readonly offers: readonly Offer[];
  readonly onPick: (offer: Offer) => void;
  /** Adds what nothing on offer names, while the list can take more. */
  readonly onAdd: ((text: string) => void) | undefined;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const choices = offers.map((offer, at) => ({
    wish: "wish" in offer,
    value: String(at),
    label: offerName(t, offer),
    note: "wish" in offer ? undefined : count(offer.count, locale),
  }));
  const pick = (value: string) => {
    const offer = offers[Number(value)];
    if (offer !== undefined) onPick(offer);
  };
  const groups = [
    { label: t("findJobs.look.wishes"), choices: choices.filter(({ wish }) => wish) },
    { label: t("findJobs.look.postings"), choices: choices.filter(({ wish }) => !wish) },
  ]
    .filter((group) => group.choices.length > 0)
    .map((group) => ({ ...group, selected: null, onPick: pick }));
  return (
    <SearchPicker
      part="list-filter"
      label={t("findJobs.look.filterName")}
      triggerClass={ADD_CHIP}
      trigger={
        <>
          <Icon icon={Plus} />
          {t("findJobs.look.filter")}
        </>
      }
      groups={groups}
      adds={
        onAdd && {
          label: (typed) => t("findJobs.look.addFilter", { what: isolated(typed) }),
          description: t("findJobs.look.addFilterWhy"),
          onAdd,
          refuses: (typed) =>
            typed.length > WISH_MAX
              ? t("findJobs.look.addFilterLong", { max: count(WISH_MAX, locale) })
              : undefined,
        }
      }
      words={pickerWords(t)}
      side="bottom"
      align="start"
      popupClass="w-72"
    />
  );
}

/** What the person can do while the look is at work, and how many jobs it has by now. */
function WhileAtWork({ look }: { readonly look: Look }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { stage, goesOn, found } = look;
  if (stoppedEarly(look) !== undefined) return <Says>{t("findJobs.look.finishing")}</Says>;
  if (stage !== "reading") return <Says>{t("findJobs.look.goesOn")}</Says>;
  return (
    <Says>
      {goesOn === null ? null : (
        <span className="me-1 text-ink">
          {t("findJobs.look.soFar", { n: count(found, locale), max: count(JOBS_MAX, locale) })}
        </span>
      )}
      {t("findJobs.look.whileReading")}
    </Says>
  );
}

const Says = ({ children }: { readonly children: ReactNode }) => (
  <p className="px-4 text-small text-ink-muted">{children}</p>
);

interface LookHeadProps {
  readonly look: Look;
  readonly list: FoundList;
  readonly actions: LookActions;
}

/** What the look does or read, and beside it the way to the page of the list. */
function Status({ look, list, actions }: LookHeadProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { now } = useFrameData();
  // The browser says itself when it does not answer.
  const onShow = useTabState(window.reportError)?.address;
  const opening = use(FindHereContext)?.again === look.id;
  const opens = offersPage(look, onShow) && !rowsHavePage(look);
  const { stage, lookedAt } = look;
  const does = opening
    ? t("findAgain.opening")
    : statusWords(t, look, list.unjudged, { locale, now });
  const words =
    does === undefined ||
    opening ||
    (stage !== "searching" && stage !== "reading") ||
    lookedAt === null
      ? does
      : t("findJobs.look.since", {
          what: does,
          when: whenWords(t, new Date(lookedAt), now, locale).when,
        });
  return (
    <div
      className={words === undefined && !opens ? "hidden" : "flex min-h-8 items-center gap-2 px-4"}
    >
      <div role="status" className="flex min-w-0 flex-1 items-center gap-2 text-small">
        {lookWorks(look) || opening ? <Turning /> : null}
        {words === undefined ? null : (
          <span className="min-w-0 text-ink-muted wrap-anywhere">{words}</span>
        )}
      </div>
      {opens ? (
        <Button size="small" icon={ExternalLink} onClick={actions.openPage}>
          {t("findJobs.look.page")}
        </Button>
      ) : null}
    </div>
  );
}

export function LookHead({ look, list, actions }: LookHeadProps) {
  const { t } = useTranslation();
  const working = lookWorks(look);
  const opening = use(FindHereContext)?.again === look.id;
  const goesOn = wayOn({ ...look, jobs: look.jobs.length })?.kind === "more";
  const { chips, offers } = list;
  const add =
    working || look.jobs.length === 0 || look.wishes.length >= WISHES_MAX
      ? undefined
      : actions.addWish;
  const filters = offers.length > 0 || add !== undefined;
  const stop = (
    <Button
      size="small"
      icon={Square}
      className={FILLED}
      disabled={actions.stopping}
      onClick={actions.stop}
    >
      {t("findJobs.look.stop")}
    </Button>
  );
  const again = look.follows || canLookAgain(look) ? <AgainButton look={look} /> : undefined;
  return (
    <div className="flex shrink-0 flex-col gap-2 border-b border-line pb-3">
      <ListHeader title={look.name} search={look.id} end={working || opening ? stop : again} />
      <Status look={look} list={list} actions={actions} />
      {working ? <WhileAtWork look={look} /> : null}
      {goesOn ? <Says>{t("findJobs.look.moreAtEnd")}</Says> : null}
      {chips.length === 0 && !filters ? null : (
        <div className="px-4">
          <Chips label={t("findJobs.look.filterName")}>
            {chips.map((chip) => {
              const name = chipName(t, chip);
              return <Chip key={name} name={name} onRemove={() => actions.takeOff(chip)} />;
            })}
            {filters ? (
              <li className={ADD_ITEM}>
                <FilterPicker offers={offers} onPick={actions.offer} onAdd={add} />
              </li>
            ) : null}
          </Chips>
        </div>
      )}
    </div>
  );
}
