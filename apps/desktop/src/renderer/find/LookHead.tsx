// The top of a search's pane: its name, what is being read, and the chips that sort its list.
import { Button, FOCUS, Icon, IconButton, SearchPicker, SidebarButton } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { ArrowLeft, Ellipsis, ExternalLink, LoaderCircle, Plus, Square } from "lucide-react";
import { type ReactNode, use } from "react";
import { useTranslation } from "react-i18next";
import { type Look, WISH_MAX, WISHES_MAX } from "../../shared/find-jobs.ts";
import { count, isolated, type Locale } from "../format.ts";
import { RowMenuContext } from "../frame/row-menu.ts";
import { searchMenuId } from "../frame/SearchActions.tsx";
import { useLocale } from "../i18n.ts";
import { pickerWords } from "../picker-words.ts";
import { useTabState } from "../workspace/LiveBrowser.tsx";
import { ADD_CHIP, ADD_ITEM, Chip, Chips } from "./Chips.tsx";
import { FIND_ROUTE } from "./find-route.ts";
import type { Chip as Used, FoundList, Offer } from "./found-list.ts";
import { offersPage } from "./list-page.ts";
import type { LookActions } from "./look-actions.ts";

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
    <header className="flex shrink-0 items-start gap-2 px-4 pt-3">
      <SidebarButton />
      <div className="min-w-0 flex-1">
        <a
          href={`#${FIND_ROUTE}`}
          className={`-ms-1 inline-flex h-6 items-center gap-1 rounded-control px-1 text-small text-ink-muted hover:text-ink ${FOCUS}`}
        >
          <Icon icon={ArrowLeft} pointing />
          {t("findJobs.title")}
        </a>
        <h1 dir="auto" className="text-title leading-snug font-semibold wrap-anywhere">
          {title}
        </h1>
      </div>
      {end}
      {search === undefined || menu === undefined ? null : (
        <IconButton
          name={t("searches.actions", { name: title })}
          icon={Ellipsis}
          aria-haspopup="dialog"
          onClick={(event) => menu(searchMenuId(search), event.currentTarget)}
        />
      )}
    </header>
  );
}

export const isWorking = ({ stage }: Pick<Look, "stage">): boolean =>
  stage === "reading" || stage === "judging";

/** What the look does now, or what it read, in a line under its name. */
function statusWords(t: TFunction, look: Look, unjudged: number, locale: Locale) {
  const { stage, site: host, elsewhere, jobs, total } = look;
  if (host === null) return undefined;
  const site = isolated(host);
  if (stage === "reading") return t("findJobs.look.reading", { site });
  if (stage === "judging")
    return t("findJobs.look.judging", { count: unjudged, n: count(unjudged, locale) });
  if (jobs.length === 0) return site;
  const read = jobs.length;
  const n = count(read, locale);
  if (elsewhere) return t("findJobs.look.readLast", { count: read, n, site });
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
    label: chipName(t, "wish" in offer ? offer : { label: offer.label, keep: offer.keep }),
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
          onAdd: (typed) => onAdd(typed.slice(0, WISH_MAX)),
        }
      }
      words={pickerWords(t)}
      side="bottom"
      align="start"
      popupClass="w-72"
    />
  );
}

interface LookHeadProps {
  readonly look: Look;
  readonly list: FoundList;
  readonly actions: LookActions;
}

export function LookHead({ look, list, actions }: LookHeadProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const working = isWorking(look);
  // The browser says itself when it does not answer.
  const onShow = useTabState(window.reportError)?.address;
  const status = statusWords(t, look, list.unjudged, locale);
  const { chips, offers } = list;
  const add =
    working || look.jobs.length === 0 || look.wishes.length >= WISHES_MAX
      ? undefined
      : actions.addWish;
  const filters = offers.length > 0 || add !== undefined;
  const stop = (
    <Button size="small" icon={Square} disabled={actions.stopping} onClick={actions.stop}>
      {t("findJobs.look.stop")}
    </Button>
  );
  return (
    <div className="flex shrink-0 flex-col gap-3 border-b border-line pb-3">
      <ListHeader title={look.name} search={look.id} end={working ? stop : undefined} />
      <div role="status" className="flex items-center gap-2 px-4 text-small empty:hidden">
        {working ? (
          <Icon icon={LoaderCircle} className="animate-spin text-link motion-reduce:animate-none" />
        ) : null}
        {status === undefined ? null : (
          <span className="min-w-0 text-ink-muted wrap-anywhere">{status}</span>
        )}
      </div>
      {working ? (
        <p className="px-4 text-small text-ink-muted">{t("findJobs.look.goesOn")}</p>
      ) : null}
      {offersPage(look, onShow) ? (
        <div className="px-4">
          <Button size="small" icon={ExternalLink} onClick={actions.openPage}>
            {t("findJobs.look.page")}
          </Button>
        </div>
      ) : null}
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
