import { Building2, LayoutList, type LucideIcon, Mail, Plus } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { AppFrame } from "../frame/AppFrame.tsx";
import { count, sinceShort } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import { APPLICATIONS, NOW, SETTLED, WORKING_ON } from "../preview/data/index.ts";
import { findKept } from "../preview/data/others.ts";
import type { Listed, Route, Status } from "../preview/model.ts";
import { Button, CutText, Dot, FOCUS, Icon, PageHeader } from "@applycalm/ui";
import type { SettingsState } from "../use-settings.ts";
import { routeWord, STATUSES, statusMark, statusWord } from "../workspace/words.ts";
import { NextStep } from "./NextStep.tsx";
import { closedBeforeApplying, PostingMark } from "./PostingMark.tsx";
import { ApplicationRecord } from "./Record.tsx";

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

function Row({ application, selected, narrow }: RowProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const working = [...WORKING_ON, ...SETTLED].some((candidate) => candidate.id === application.id);
  const page = working ? "workspace" : "applications";
  const row = useShownWhenSelected(selected);
  return (
    <a
      ref={row}
      href={`#preview/${page}/${application.id}`}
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
            {sinceShort(application.changed, NOW, language)}
          </span>
        </span>
        <span className="flex items-center gap-3">
          <span className="flex min-w-0 flex-1 items-center gap-2 text-small text-ink-muted">
            <CutText text={application.company} className="min-w-0" />
            {narrow ? null : (
              <>
                <Dot />
                <CutText text={application.location} className="min-w-0" />
              </>
            )}
            <Dot />
            <Icon icon={ROUTE_ICONS[application.route]} />
            <span className="sr-only">{routeWord(t, application.route)}</span>
            {closedBeforeApplying(application) ? (
              <>
                <Dot />
                <PostingMark />
              </>
            ) : null}
          </span>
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
}

/** One status's applications, newest first, under the status word and their count. */
function Group({ status, rows, selectedId, narrow }: GroupProps) {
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
              selected={application.id === selectedId}
              narrow={narrow}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

interface ApplicationsProps {
  readonly route: string;
  readonly selectedId: string | undefined;
  readonly state: SettingsState;
}

/**
 * The Applications list, grouped by status as in Linear: the groups that wait on the person
 * first, and an empty group left out (DESIGN.md, A row of the Applications list). A chosen
 * application that is not in progress opens its record beside the list, as in Linear.
 */
export function Applications({ route, selectedId, state }: ApplicationsProps) {
  const { t } = useTranslation();
  const kept = findKept(selectedId);
  const width =
    kept === undefined ? "flex-1" : "w-list-narrow shrink-0 border-e border-line wide:w-list";
  const groups = STATUSES.map((status) => ({
    status,
    rows: APPLICATIONS.filter((application) => application.status === status).toSorted(
      (a, b) => b.changed.getTime() - a.changed.getTime(),
    ),
  })).filter((group) => group.rows.length > 0);
  return (
    <AppFrame screen={route} current="applications" state={state}>
      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader title={t("frame.applications")}>
          <Button
            kind="main"
            icon={Plus}
            onClick={() => {
              location.hash = "#preview/workspace/new";
            }}
          >
            {t("applications.addJob")}
          </Button>
        </PageHeader>
        <div className="flex min-h-0 flex-1">
          <div data-part="list" className={`min-h-0 overflow-y-auto ${width}`}>
            <div className="flex flex-col gap-4 p-4">
              {groups.map((group) => (
                <Group
                  key={group.status}
                  status={group.status}
                  rows={group.rows}
                  selectedId={selectedId}
                  narrow={kept !== undefined}
                />
              ))}
            </div>
          </div>
          {kept === undefined ? null : <ApplicationRecord key={kept.id} kept={kept} />}
        </div>
      </div>
    </AppFrame>
  );
}
