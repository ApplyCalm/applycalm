import { Building2, LayoutList, type LucideIcon, Mail, Plus } from "lucide-react";
import { Fragment, type ReactNode, useEffect, useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { AppFrame } from "../frame/AppFrame.tsx";
import { count, sinceShort } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import { useFrameData } from "../frame/frame-data.ts";
import type { Kept, Listed, Route, Status } from "../preview/model.ts";
import { Button, CutText, Dot, FOCUS, Icon, PageHeader } from "@applycalm/ui";
import type { SettingsState } from "../use-settings.ts";
import { routeWord, STATUSES, statusMark, statusWord } from "../workspace/words.ts";
import { NextStep } from "./NextStep.tsx";
import { closedBeforeApplying } from "./closed-posting.ts";
import { PostingMark } from "./PostingMark.tsx";
import { ApplicationRecord, type SavedCv } from "./Record.tsx";

const ROUTE_ICONS: Record<Route, LucideIcon> = {
  site: Building2,
  board: LayoutList,
  email: Mail,
};

/** The first letter as a reader sees it, so a letter with a mark stays whole. */
function firstLetter(text: string): string {
  const letters = new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text);
  for (const { segment } of letters) return segment;
  return "";
}

/** The company's initial on a square from the neutrals. The app fetches no logos (DESIGN.md). */
function Initial({ company }: { readonly company: string }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-8 shrink-0 place-items-center rounded-control border border-line bg-raised text-small font-medium text-ink-muted"
    >
      {firstLetter(company)}
    </span>
  );
}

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
          <Icon icon={ROUTE_ICONS[application.route]} />
          <span className="sr-only">{routeWord(t, application.route)}</span>
        </>
      ),
    });
  if (closedBeforeApplying(application)) items.push({ key: "closed", node: <PostingMark /> });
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
  const language = useLanguage();
  const row = useShownWhenSelected(selected);
  return (
    <a
      ref={row}
      href={href}
      aria-current={selected ? "true" : undefined}
      className={`flex h-14 items-center gap-3 rounded-control px-3 hover:bg-sunken aria-[current=true]:bg-line ${FOCUS}`}
    >
      <Initial company={application.company} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-baseline gap-3">
          <CutText
            data-role=""
            text={application.role}
            className="min-w-0 flex-1 text-body font-medium"
          />
          <span className="shrink-0 text-meta text-ink-muted tabular-nums">
            {sinceShort(application.changed, now, language)}
          </span>
        </span>
        <span className="flex items-center gap-3">
          <RowMeta application={application} narrow={narrow} />
          <NextStep application={application} />
        </span>
      </span>
    </a>
  );
}

interface GroupProps {
  readonly status: Status;
  readonly rows: readonly Listed[];
  readonly selectedId: string | undefined;
  readonly narrow: boolean;
  readonly now: Date;
  readonly hrefOf: (application: Listed) => string;
}

/** One status's applications, newest first, under the status word and their count. */
function Group({ status, rows, selectedId, narrow, now, hrefOf }: GroupProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const id = useId();
  const mark = statusMark(status);
  return (
    <section aria-labelledby={id}>
      <h2
        id={id}
        className="flex h-8 items-center gap-2 rounded-control bg-sunken px-3 text-small font-medium"
      >
        <Icon icon={mark.icon} className={mark.tone} />
        <span>{statusWord(t, status)}</span>
        <span className="text-ink-muted tabular-nums">{count(rows.length, language)}</span>
      </h2>
      <ul className="mt-1 flex flex-col gap-0.5">
        {rows.map((application) => (
          <li key={application.id}>
            <Row
              application={application}
              href={hrefOf(application)}
              now={now}
              selected={application.id === selectedId}
              narrow={narrow}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The page before the person has added a job: what an application is here, and how one starts. */
function NoApplications() {
  const { t } = useTranslation();
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex max-w-2xl flex-col gap-2 px-6 py-6">
        <p className="text-body text-ink-muted">{t("applications.intro")}</p>
        <p className="text-body text-ink-muted">{t("applications.none")}</p>
      </div>
    </div>
  );
}

interface ApplicationsProps {
  readonly route: string;
  /** Undefined while the applications are read, when the page shows its header only. */
  readonly applications: readonly Listed[] | undefined;
  /** The applications could not be read. */
  readonly readFailed?: boolean;
  /** The time each row's last change counts from. */
  readonly now: Date;
  readonly selectedId?: string | undefined;
  /** The record of the chosen application, when it is not in progress. */
  readonly kept?: Kept | undefined;
  /** Moves the chosen record's application to the status the person chose. */
  readonly onMove?: ((status: Status) => void) | undefined;
  /** Where the chosen record reads the CV it sent. */
  readonly savedCv?: SavedCv | undefined;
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
  return (
    <AppFrame screen={props.route} current="applications" state={props.state}>
      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader title={t("frame.applications")}>
          <Button
            kind="main"
            icon={Plus}
            onClick={() => {
              location.hash = `${base}workspace/new`;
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

/** The groups beside a chosen record, or what the page says with none, or while it reads them. */
function ApplicationsBody(props: ApplicationsProps) {
  const { t } = useTranslation();
  const { applications, readFailed = false, kept } = props;
  if (applications === undefined)
    return readFailed ? (
      <p role="alert" className="mx-auto max-w-2xl px-6 py-6 text-body text-danger">
        {t("applications.readFailed")}
      </p>
    ) : null;
  if (applications.length === 0) return <NoApplications />;
  const width =
    kept === undefined ? "flex-1" : "w-list-narrow shrink-0 border-e border-line wide:w-list";
  const groups = STATUSES.map((status) => ({
    status,
    rows: applications
      .filter((application) => application.status === status)
      .toSorted((a, b) => b.changed.getTime() - a.changed.getTime()),
  })).filter((group) => group.rows.length > 0);
  return (
    <div className="flex min-h-0 flex-1">
      <div data-part="list" className={`min-h-0 overflow-y-auto ${width}`}>
        <div className="flex flex-col gap-4 p-4">
          {groups.map((group) => (
            <Group
              key={group.status}
              status={group.status}
              rows={group.rows}
              selectedId={props.selectedId}
              narrow={kept !== undefined}
              now={props.now}
              hrefOf={props.hrefOf}
            />
          ))}
        </div>
      </div>
      {kept === undefined ? null : (
        <ApplicationRecord
          key={kept.id}
          kept={kept}
          onMove={props.onMove}
          savedCv={props.savedCv}
        />
      )}
    </div>
  );
}
