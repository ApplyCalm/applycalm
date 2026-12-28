import { CircleCheck, Clock, type LucideIcon, Pin, Plus, SearchCheck } from "lucide-react";
import { Fragment, type ReactNode, useEffect, useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { SEARCH_QUERY_MAX } from "../../shared/threads.ts";
import { AppFrame } from "../frame/AppFrame.tsx";
import { count, sinceShort } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { useFrameData } from "../frame/frame-data.ts";
import type { Kept, Listed, Status } from "../preview/model.ts";
import { Button, CutText, Dot, FOCUS, Icon, PageHeader, SearchField } from "@applycalm/ui";
import type { SettingsState } from "../use-settings.ts";
import { EmployersButton } from "../employers/EmployerLinks.tsx";
import { FIND_ROUTE } from "../find/find-route.ts";
import { PageLink } from "../workspace/PageLink.tsx";
import { ROUTES, routeWord, STATUSES, statusMark, statusWord } from "../workspace/words.ts";
import { CompanyInitial } from "./CompanyInitial.tsx";
import { NextStep } from "./NextStep.tsx";
import { FollowUpMark } from "./FollowUpMark.tsx";
import { followUpDue } from "./follow-up-days.ts";
import { rowMarks } from "./RowMarks.tsx";
import { SearchFilter, type SearchFilterState } from "./SearchFilter.tsx";
import { newInSearch } from "./search-route.ts";
import type { ThreadActions } from "./Organize.tsx";
import { ReadFailed } from "../ReadFailed.tsx";
import { SeeWaiting } from "../turn/WaitingLinks.tsx";
import { ApplicationRecord, type SavedCv } from "./Record.tsx";
import type { RecordingCalls } from "./Recording.tsx";

interface RowProps {
  readonly application: Listed;
  readonly href: string;
  readonly now: Date;
  readonly selected: boolean;
  /** The list sits beside a record, so a row leaves out the location and the company reads whole. */
  readonly narrow: boolean;
}

/**
 * A row opened from elsewhere may sit below the fold, and the page must show it. Before the
 * fonts are in, the list can be laid out a pixel off, so the row is scrolled to after them.
 */
function useShownWhenSelected(selected: boolean) {
  const row = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (!selected) return undefined;
    let shown = true;
    const scroll = async () => {
      await document.fonts.ready;
      if (shown) row.current?.scrollIntoView({ block: "nearest" });
    };
    void scroll();
    return () => {
      shown = false;
    };
  }, [selected]);
  return row;
}

/** The row's second line, joining only present facts with dots so an unread row never leads with a dot. */
function RowMeta({
  application,
  narrow,
}: {
  readonly application: Listed;
  readonly narrow: boolean;
}) {
  const { t } = useTranslation();
  const items: { readonly key: string; readonly node: ReactNode }[] = [];
  if (application.company !== "")
    items.push({
      key: "company",
      node: <CutText text={application.company} className="min-w-0" />,
    });
  if (!narrow && application.location !== undefined && application.location !== "")
    items.push({
      key: "location",
      node: <CutText text={application.location} className="min-w-0" />,
    });
  if (application.route !== undefined)
    items.push({
      key: "route",
      node: (
        <>
          <Icon icon={ROUTES[application.route].icon} className={ROUTES[application.route].look} />
          <span className="sr-only">{routeWord(t, application.route)}</span>
        </>
      ),
    });
  items.push(...rowMarks(application));
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2 text-small text-ink-muted">
      {items.map((item, index) => (
        <Fragment key={item.key}>
          {index === 0 ? null : <Dot />}
          {item.node}
        </Fragment>
      ))}
    </span>
  );
}

function Row({ application, href, now, selected, narrow }: RowProps) {
  const locale = useLocale();
  const row = useShownWhenSelected(selected);
  return (
    <a
      ref={row}
      href={href}
      aria-current={selected ? "true" : undefined}
      className={`group flex h-14 items-center gap-3 rounded-control px-3 hover:bg-lit/60 aria-[current=true]:bg-lit ${FOCUS}`}
    >
      <CompanyInitial company={application.company} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-baseline gap-3">
          <CutText
            data-role=""
            text={application.role}
            className="min-w-0 flex-1 text-body font-medium"
          />
          <span className="shrink-0 text-meta text-ink-muted tabular-nums">
            {sinceShort(application.changed, now, locale)}
          </span>
        </span>
        <span className="flex items-center gap-3">
          <RowMeta application={application} narrow={narrow} />
          <NextStep application={application} />
          {followUpDue(application, now) ? <FollowUpMark /> : null}
        </span>
      </span>
    </a>
  );
}

interface GroupProps {
  /** The way to Your turn, on the first group that needs the person. */
  readonly beside: ReactNode;
  readonly status: Status;
  readonly rows: readonly Listed[];
  readonly selectedId: string | undefined;
  readonly narrow: boolean;
  readonly now: Date;
  readonly hrefOf: (application: Listed) => string;
}

interface SectionGroupProps {
  /** What stands at the end of the heading's line. */
  readonly beside?: ReactNode;
  readonly icon: LucideIcon;
  readonly tone: string;
  readonly heading: string;
  readonly rows: readonly Listed[];
  readonly selectedId: string | undefined;
  readonly narrow: boolean;
  readonly now: Date;
  readonly hrefOf: (application: Listed) => string;
}

function SectionGroup(props: SectionGroupProps) {
  const locale = useLocale();
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <div className="flex min-h-8 items-center justify-between gap-2 rounded-control bg-sunken ps-3 has-[a]:py-1 has-[a]:pe-1">
        <h2 id={id} className="flex items-center gap-2 text-small font-medium">
          <Icon icon={props.icon} className={props.tone} />
          <span>{props.heading}</span>
          <span className="text-ink-muted tabular-nums">{count(props.rows.length, locale)}</span>
        </h2>
        {props.beside}
      </div>
      <ul className="mt-1 flex flex-col gap-0.5">
        {props.rows.map((application) => (
          <li key={application.id}>
            <Row
              application={application}
              href={props.hrefOf(application)}
              now={props.now}
              selected={application.id === props.selectedId}
              narrow={props.narrow}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One status's applications, newest first, under the status word and their count. */
function Group({ status, rows, selectedId, narrow, now, hrefOf, beside }: GroupProps) {
  const { t } = useTranslation();
  const mark = statusMark(status);
  return (
    <SectionGroup
      beside={beside}
      icon={mark.icon}
      tone={mark.tone}
      heading={statusWord(t, status)}
      rows={rows}
      selectedId={selectedId}
      narrow={narrow}
      now={now}
      hrefOf={hrefOf}
    />
  );
}

/** The page before the person has added a job: what an application is here, and how one starts. */
function NoApplications() {
  const { t } = useTranslation();
  return (
    <div className="min-h-0 flex-1 page-scroll overflow-y-auto">
      <div className="mx-auto flex max-w-2xl flex-col gap-2 px-6 py-6">
        <p className="text-body text-ink-muted">{t("applications.intro")}</p>
        <p className="text-body text-ink-muted">{t("applications.none")}</p>
        <div className="mt-2">
          <PageLink icon={SearchCheck} to={FIND_ROUTE} words={t("findJobs.title")} />
        </div>
      </div>
    </div>
  );
}

/** Live-only search, pin, snooze and settle controls for the Applications page. */
export interface ApplicationsControls {
  readonly query: string;
  readonly onQuery: (query: string) => void;
  readonly matchedIds: ReadonlySet<string> | undefined;
  readonly searchFailed: boolean;
  readonly pinnedIds: ReadonlySet<string>;
  readonly snoozedIds: ReadonlySet<string>;
  /** Whether an application rests in Settled. */
  readonly rests: (application: Listed) => boolean;
  readonly threadActions: ThreadActions | undefined;
  /** The job search the page shows, or undefined while the person has none. */
  readonly filter: SearchFilterState | undefined;
}

interface ApplicationsProps {
  readonly route: string;
  /** Undefined while the applications are read, when the page shows its header only. */
  readonly applications: readonly Listed[] | undefined;
  /** Reads once more, once they could not be read. */
  readonly readAgain?: (() => Promise<void>) | undefined;
  /** The time each row's last change counts from. */
  readonly now: Date;
  readonly selectedId?: string | undefined;
  /** The record of the chosen application, when it is not in progress. */
  readonly kept?: Kept | undefined;
  /** Moves the chosen record's application to the status the person chose. */
  readonly onMove?: ((status: Status) => void) | undefined;
  /** Where the chosen record reads the CV it sent. */
  readonly savedCv?: SavedCv | undefined;
  /** Where the chosen record reads the recording of its tab. */
  readonly recording?: RecordingCalls | undefined;
  /** Live-only search, pin, snooze and settle controls; omitted in previews. */
  readonly controls?: ApplicationsControls | undefined;
  /** Where a row opens: an application in progress in the Workspace, any other in its record. */
  readonly hrefOf: (application: Listed) => string;
  readonly state: SettingsState;
}

/**
 * The Applications list, grouped by status as in Linear: the groups that wait on the person
 * first, and an empty group left out (DESIGN.md, A row of the Applications list). A chosen
 * application that is not in progress opens its record beside the list, as in Linear.
 */
export function Applications(props: ApplicationsProps) {
  const { t } = useTranslation();
  const { base } = useFrameData();
  const shown = props.controls?.filter?.shown;
  const parent = { name: t("frame.applications"), href: `${base}applications` };
  return (
    <AppFrame
      screen={props.route}
      current="applications"
      state={props.state}
      openId={props.kept?.id}
    >
      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader title={shown?.name ?? parent.name} {...(shown ? { parent } : {})}>
          {/* The preview pages have no main process to ask, and a job search is about its own jobs. */}
          {props.controls === undefined || shown ? null : <EmployersButton />}
          <Button
            kind="main"
            icon={Plus}
            onClick={() => {
              location.hash = shown ? newInSearch(shown.id) : `${base}workspace/new`;
            }}
          >
            {t("applications.addJob")}
          </Button>
        </PageHeader>
        <ApplicationsBody {...props} />
      </div>
    </AppFrame>
  );
}

const newestFirst = (rows: readonly Listed[]) =>
  rows.toSorted((a, b) => b.changed.getTime() - a.changed.getTime());

type Shelf = "settled" | "snoozed" | "pinned" | "status";

/** The part of the list an application stands in. Settled comes before a snooze or a pin it keeps. */
function shelfOf(app: Listed, controls: ApplicationsControls | undefined): Shelf {
  if (controls === undefined) return "status";
  if (controls.rests(app)) return "settled";
  if (controls.snoozedIds.has(app.id)) return "snoozed";
  return controls.pinnedIds.has(app.id) ? "pinned" : "status";
}

function partitionRows(visible: readonly Listed[], controls: ApplicationsControls | undefined) {
  const on = (shelf: Shelf) =>
    newestFirst(visible.filter((app) => shelfOf(app, controls) === shelf));
  const rest = on("status");
  const groups = STATUSES.map((status) => ({
    status,
    rows: rest.filter((application) => application.status === status),
  })).filter((group) => group.rows.length > 0);
  return { pinned: on("pinned"), groups, snoozed: on("snoozed"), settled: on("settled") };
}

function GroupedList({
  visible,
  props,
}: {
  readonly visible: readonly Listed[];
  readonly props: ApplicationsProps;
}) {
  const { t } = useTranslation();
  const { controls, kept, selectedId, now, hrefOf } = props;
  const { pinned, groups, snoozed, settled } = partitionRows(visible, controls);
  const list = { selectedId, narrow: kept !== undefined, now, hrefOf };
  const first = groups.find(({ status }) => status === "needsYou" || status === "ready");
  const shelf = (rows: readonly Listed[], icon: LucideIcon, heading: string, tone: string) =>
    rows.length === 0 ? null : (
      <SectionGroup icon={icon} tone={tone} heading={heading} rows={rows} {...list} />
    );
  return (
    <>
      {pinned.length === 0 ? null : (
        <SectionGroup
          // With what waits pinned, no group of it is there to have the way to all of it.
          beside={first === undefined ? <SeeWaiting /> : null}
          icon={Pin}
          tone="text-link"
          heading={t("applications.pinned")}
          rows={pinned}
          {...list}
        />
      )}
      {groups.map((group) => (
        <Group
          key={group.status}
          status={group.status}
          rows={group.rows}
          beside={group === first ? <SeeWaiting /> : null}
          {...list}
        />
      ))}
      {shelf(snoozed, Clock, t("applications.snoozed"), "text-ink-muted")}
      {shelf(settled, CircleCheck, t("applications.settled"), "text-ink-muted")}
    </>
  );
}

/** The search over the list, and the job search it holds once the person has one. */
function Find({ controls }: { readonly controls: ApplicationsControls }) {
  const { t } = useTranslation();
  const { filter } = controls;
  const field = (
    <SearchField
      label={t("applications.searchLabel")}
      placeholder={t("applications.searchPlaceholder")}
      value={controls.query}
      maxLength={SEARCH_QUERY_MAX}
      onChange={controls.onQuery}
    />
  );
  if (filter === undefined) return field;
  return (
    <div className="flex flex-wrap gap-2">
      <div className="max-w-sm min-w-48 flex-1">{field}</div>
      <SearchFilter filter={filter} />
    </div>
  );
}

/** The groups beside a chosen record, or what the page says with none, or while it reads them. */
function ApplicationsBody(props: ApplicationsProps) {
  const { t } = useTranslation();
  const { applications, readAgain, kept, controls } = props;
  if (applications === undefined)
    return readAgain === undefined ? null : (
      <ReadFailed
        words={t("applications.readFailed")}
        again={readAgain}
        className="mx-auto w-full max-w-2xl px-6 py-6"
      />
    );
  if (applications.length === 0) return <NoApplications />;
  const width =
    kept === undefined ? "flex-1" : "w-list-narrow shrink-0 border-e border-line wide:w-list";
  const searching = controls !== undefined && controls.query.trim() !== "";
  const filter = controls?.filter;
  const held =
    filter?.shown === undefined
      ? applications
      : applications.filter(({ id }) => filter.holds.has(id));
  const visible =
    searching && controls.matchedIds !== undefined
      ? held.filter((app) => controls.matchedIds?.has(app.id) === true)
      : held;
  return (
    <div className="flex min-h-0 flex-1">
      {/* Positioned, so the rows' hidden words scroll with their rows. */}
      <div data-part="list" className={`relative min-h-0 page-scroll overflow-y-auto ${width}`}>
        <div className="flex flex-col gap-4 p-4">
          {controls === undefined ? null : <Find controls={controls} />}
          {controls?.searchFailed === true ? (
            <p role="alert" className="text-small text-danger">
              {t("applications.searchFailed")}
            </p>
          ) : searching && controls.matchedIds === undefined ? null : searching &&
            visible.length === 0 ? (
            <p className="text-body text-ink-muted">{t("applications.noMatch")}</p>
          ) : visible.length === 0 ? (
            <p className="text-body text-ink-muted">{t("searches.empty")}</p>
          ) : (
            <GroupedList visible={visible} props={props} />
          )}
        </div>
      </div>
      {kept === undefined ? null : (
        <ApplicationRecord
          key={kept.id}
          kept={kept}
          onMove={props.onMove}
          savedCv={props.savedCv}
          recording={props.recording}
          threadActions={controls?.threadActions}
          shownSearch={filter?.shown?.id}
        />
      )}
    </div>
  );
}
