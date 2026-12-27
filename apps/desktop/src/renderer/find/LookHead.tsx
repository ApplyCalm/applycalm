// The top of a search's pane: its name, what is being read, and the chips that sort its list.
import { Button, FOCUS, Icon, IconButton, SearchPicker, SidebarButton } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { ArrowLeft, ExternalLink, LoaderCircle, Plus, Square } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Look } from "../../shared/find-jobs.ts";
import { count, isolated, type Locale } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { pickerWords } from "../picker-words.ts";
import { ADD_CHIP, ADD_ITEM, Chip, Chips } from "./Chips.tsx";
import { FIND_ROUTE } from "./find-route.ts";
import type { Chip as Used, FoundList, Offer } from "./found-list.ts";
import type { LookActions } from "./look-actions.ts";

/** The name of the search under the way back to Find jobs, as an application names its search. */
export function ListHeader({ title, end }: { readonly title: string; readonly end?: ReactNode }) {
  const { t } = useTranslation();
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
}: {
  readonly offers: readonly Offer[];
  readonly onPick: (offer: Offer) => void;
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
  const status = statusWords(t, look, list.unjudged, locale);
  const { chips, offers } = list;
  const stop = (
    <Button size="small" icon={Square} disabled={actions.stopping} onClick={actions.stop}>
      {t("findJobs.look.stop")}
    </Button>
  );
  return (
    <div className="flex shrink-0 flex-col gap-3 border-b border-line pb-3">
      <ListHeader title={look.name} end={working ? stop : undefined} />
      <div role="status" className="flex items-center gap-2 px-4 text-small empty:hidden">
        {working ? (
          <Icon icon={LoaderCircle} className="animate-spin text-link motion-reduce:animate-none" />
        ) : null}
        {status === undefined ? null : (
          <span className="min-w-0 text-ink-muted wrap-anywhere">{status}</span>
        )}
        {look.site === null || working ? null : (
          <IconButton
            icon={ExternalLink}
            name={t("findJobs.look.page")}
            className="-my-1.5"
            onClick={actions.openPage}
          />
        )}
      </div>
      {chips.length === 0 && offers.length === 0 ? null : (
        <div className="px-4">
          <Chips label={t("findJobs.look.filterName")}>
            {chips.map((chip) => {
              const name = chipName(t, chip);
              return <Chip key={name} name={name} onRemove={() => actions.takeOff(chip)} />;
            })}
            {offers.length === 0 ? null : (
              <li className={ADD_ITEM}>
                <FilterPicker offers={offers} onPick={actions.offer} />
              </li>
            )}
          </Chips>
        </div>
      )}
    </div>
  );
}
