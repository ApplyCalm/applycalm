// The jobs of a list in their three groups, each with what fits and what is missing in the words
// of its posting. A job the person started has no tick, and one left out says why.
import { Button, CheckboxField, FOCUS, Icon, IconButton } from "@applycalm/ui";
import type { TFunction } from "i18next";
import {
  BriefcaseBusiness,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  CircleSlash,
  ExternalLink,
  type LucideIcon,
  Minus,
  Rss,
  Undo2,
} from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { CHOSEN_MAX, type FoundJob } from "../../shared/find-jobs.ts";
import { count, isolated, listed, type Locale } from "../format.ts";
import { NextStep } from "../applications/NextStep.tsx";
import { useFrameData } from "../frame/frame-data.ts";
import { useLanguage, useLocale } from "../i18n.ts";
import { statusMark, statusWord } from "../workspace/words.ts";
import { type ListRow, namesPay, whyOf, whysOf } from "./found-list.ts";
import { startedRow } from "./started-row.ts";

type Counted = ReturnType<typeof whysOf>[number];

export interface RowActions {
  readonly chosen: readonly string[];
  readonly tick: (job: string) => void;
  readonly openJob: (job: string, place?: string | null) => void;
  readonly sayNo: (job: string, no: boolean) => void;
  /** Follows the employer of a job. */
  readonly follow: (job: string) => void;
  /** Whether a new job is marked, as others stand beside it. */
  readonly marked: boolean;
}

interface FactProps {
  readonly icon: LucideIcon;
  readonly iconClass: string;
  /** What the icon means, in a word before the line. */
  readonly means?: string;
  /** The posting's own words. */
  readonly quote?: string;
  readonly children: ReactNode;
}

function FactLine({ icon, iconClass, means, quote, children }: FactProps) {
  return (
    <p className="flex items-start gap-2 text-small" title={quote}>
      <Icon icon={icon} className={`mt-0.5 ${iconClass}`} />
      <span className="min-w-0 flex-1 wrap-anywhere">
        {means === undefined ? null : <span className="me-1 text-ink-muted">{means}</span>}
        {/* A line of another language keeps its full stop at its own end. */}
        <bdi>{children}</bdi>
      </span>
    </p>
  );
}

/** Why a row is left out, in few words, or undefined where the gap says it. */
function reasonOf(t: TFunction, row: ListRow): string | undefined {
  const why = whyOf(row);
  if (why === undefined || why.kind === "unfit" || why.kind === "saidNo") return undefined;
  const words = { what: isolated(why.what) };
  if (why.kind === "against") return t("findJobs.look.against", words);
  if (why.kind === "silent") return t("findJobs.out.isSilent", words);
  return why.kind === "requires"
    ? t("findJobs.out.isRequired", words)
    : t("findJobs.out.isMentioned", words);
}

/** One reason with how many jobs it holds for, such as "2 require German". */
function whyWords(t: TFunction, { kind, what, count: many }: Counted, locale: Locale): string {
  const words = { n: count(many, locale), what: isolated(what) };
  const all = {
    saidNo: t("findAgain.saidNoTo", { count: many, ...words }),
    unfit: t("findJobs.out.unfit", { count: many, ...words }),
    against: t("findJobs.out.against", { count: many, ...words }),
    requires: t("findJobs.out.requires", { count: many, ...words }),
    mentions: t("findJobs.out.mentions", { count: many, ...words }),
    silent: t("findJobs.out.silent", { count: many, ...words }),
  };
  return all[kind];
}

function Facts({ row }: { readonly row: ListRow }) {
  const { t } = useTranslation();
  const { job, missing } = row;
  const { fits, gap } = job;
  const reason = reasonOf(t, row);
  return (
    <>
      {reason === undefined ? null : (
        <FactLine icon={Minus} iconClass="text-attention">
          {reason}
        </FactLine>
      )}
      {fits === null ? null : (
        <FactLine
          icon={Check}
          iconClass="text-success"
          means={t("findJobs.look.fits")}
          quote={fits.quote}
        >
          {fits.text}
        </FactLine>
      )}
      {gap === null ? null : (
        <FactLine
          icon={Minus}
          iconClass="text-attention"
          means={t("findJobs.look.gap")}
          quote={gap.quote}
        >
          {gap.text}
        </FactLine>
      )}
      {missing.length === 0 ? null : (
        <FactLine icon={CircleHelp} iconClass="text-ink-muted">
          {t("findJobs.look.silent", { what: missing.map(isolated).join(" · ") })}
        </FactLine>
      )}
    </>
  );
}

/** How far a job's application came, as the row of Applications says it. */
function Started({ id, came }: { readonly id: string; readonly came: FoundJob["came"] }) {
  const { t } = useTranslation();
  const application = startedRow(id, useFrameData());
  if (application !== undefined && (application.waiting !== undefined || application.agent))
    return <NextStep application={application} />;
  // One that was sent or put away is on no list of the frame.
  const status = came ?? application?.status;
  if (status === undefined) return null;
  const { icon, tone } = statusMark(status);
  return (
    <span className="flex items-center gap-1 text-meta text-ink-muted">
      <Icon icon={icon} className={tone} />
      {statusWord(t, status)}
    </span>
  );
}

/** Where the job is, or that its application stands already. */
function Tick({ job, actions }: { readonly job: FoundJob; readonly actions: RowActions }) {
  const { t } = useTranslation();
  const title = <bdi className="text-body font-medium wrap-anywhere">{job.title}</bdi>;
  const { chosen, tick } = actions;
  const on = chosen.includes(job.id);
  if (job.application === null && job.no)
    return (
      <span className="flex items-center gap-2">
        <Icon icon={CircleSlash} className="text-ink-muted" />
        {title}
      </span>
    );
  if (job.application === null)
    return (
      <CheckboxField
        label={title}
        checked={on}
        disabled={!on && chosen.length >= CHOSEN_MAX}
        onCheckedChange={() => tick(job.id)}
      />
    );
  return (
    <div className="flex flex-col items-start gap-0.5">
      <span className="flex items-center gap-2">
        <Icon icon={BriefcaseBusiness} className="text-ink-muted" />
        {title}
      </span>
      <span className="ms-6 flex flex-wrap items-center gap-x-3 gap-y-0.5">
        <Started id={job.application} came={job.came} />
        <a
          href={`#workspace/${job.application}`}
          aria-label={t("findJobs.look.startedNamed", { title: isolated(job.title) })}
          className={`rounded-chip text-small text-link underline ${FOCUS}`}
        >
          {t("findJobs.look.started")}
        </a>
      </span>
    </div>
  );
}

interface JobPartProps {
  readonly job: FoundJob;
  readonly actions: RowActions;
}

/** Each site a job is on, where that is more than one, with the way to it there. */
function Sites({ job, actions }: JobPartProps) {
  const { t } = useTranslation();
  if (job.sites.length < 2) return null;
  const title = isolated(job.title);
  return (
    <div className="flex items-start gap-2 text-small text-ink-muted">
      <span className="shrink-0">{t("findAgain.listedOn")}</span>
      <ul className="flex min-w-0 flex-col items-start gap-1">
        {job.sites.map(({ place, site }) => (
          <li key={site}>
            <button
              type="button"
              aria-label={t("findAgain.openOn", { title, site: isolated(site) })}
              onClick={() => actions.openJob(job.id, place)}
              className={`rounded-chip text-start text-link underline wrap-anywhere ${FOCUS}`}
            >
              <bdi>{site}</bdi>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** That the person said no, with the way to take it back. */
function SaidNo({ job, actions }: JobPartProps) {
  const { t } = useTranslation();
  if (!job.no) return null;
  return (
    <p className="flex items-center gap-2 text-small text-ink-muted">
      <span>{t("findAgain.saidNo")}</span>
      <Button
        size="small"
        icon={Undo2}
        pointing
        aria-label={t("findAgain.undoNamed", { title: isolated(job.title) })}
        onClick={() => actions.sayNo(job.id, false)}
      >
        {t("findAgain.undo")}
      </Button>
    </p>
  );
}

/** The quiet buttons at the end of a row: the posting, a no to it, and a follow of its employer. */
function RowEnd({ job, actions }: JobPartProps) {
  const { t } = useTranslation();
  const title = isolated(job.title);
  return (
    <div className="-mt-1.5 flex shrink-0 flex-col">
      <IconButton
        icon={ExternalLink}
        name={t("findJobs.look.openJob", { title })}
        onClick={() => actions.openJob(job.id)}
      />
      {job.application !== null || job.no ? null : (
        <IconButton
          icon={CircleSlash}
          name={t("findAgain.no", { title })}
          onClick={() => actions.sayNo(job.id, true)}
        />
      )}
      {job.employer !== "open" ? null : (
        <IconButton
          icon={Rss}
          name={
            job.company === ""
              ? t("employers.followThis")
              : t("findFollowed.follow", { name: isolated(job.company) })
          }
          onClick={() => actions.follow(job.id)}
        />
      )}
    </div>
  );
}

function JobRow({ row, actions }: { readonly row: ListRow; readonly actions: RowActions }) {
  const { t } = useTranslation();
  const { job, missing } = row;
  const on = actions.chosen.includes(job.id);
  // A wish for a pay that the posting is silent on says it already.
  const noPay = namesPay(missing) ? "" : t("findJobs.look.noPay");
  const about = [job.company, job.place, job.pay === "" ? noPay : job.pay]
    .filter((part) => part !== "")
    .map(isolated)
    .join(" · ");
  return (
    <li
      data-part="found-job"
      data-job={job.id}
      className={`flex items-start gap-2 border-b border-line py-3 ps-4 pe-2 ${on ? "bg-lit" : ""}`}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Tick job={job} actions={actions} />
        <div className="flex flex-col gap-1 ps-6">
          <p className="text-small text-ink-muted wrap-anywhere">
            {job.fresh && !job.no && actions.marked ? (
              <span className="me-2 rounded-chip bg-lit px-1.5 py-0.5 text-meta font-medium text-link">
                {t("findPages.isNew")}
              </span>
            ) : null}
            {about}
          </p>
          <SaidNo job={job} actions={actions} />
          <Sites job={job} actions={actions} />
          <Facts row={row} />
        </div>
      </div>
      <RowEnd job={job} actions={actions} />
    </li>
  );
}

interface GroupProps {
  readonly name: string;
  readonly rows: readonly ListRow[];
  readonly actions: RowActions;
}

export function JobGroup({ name, rows, actions }: GroupProps) {
  const locale = useLocale();
  const id = useId();
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="flex items-baseline gap-2 px-4 pt-4 pb-1 text-body font-medium">
        {name}
        <span className="text-small font-normal text-ink-muted">{count(rows.length, locale)}</span>
      </h2>
      <ul>
        {rows.map((row) => (
          <JobRow key={row.job.id} row={row} actions={actions} />
        ))}
      </ul>
    </section>
  );
}

interface LeftOutProps extends Omit<GroupProps, "name"> {
  /** Whether no other job is listed, so there is nothing to fold these under. */
  readonly alone: boolean;
}

/** The jobs left out, folded, each with its reason once the person opens them. */
export function LeftOut({ rows, actions, alone }: LeftOutProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const locale = useLocale();
  const id = useId();
  const [folds, setFolds] = useState<boolean>();
  if (rows.length === 0) return null;
  const open = folds ?? alone;
  const why = whysOf(rows).map((each) => whyWords(t, each, locale));
  return (
    <section aria-label={t("findJobs.look.leftOut")}>
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setFolds(!open)}
          className={`flex w-full items-start gap-2 px-4 py-3 text-start text-body font-medium hover:bg-lit ${FOCUS}`}
        >
          <Icon icon={open ? ChevronDown : ChevronRight} pointing={!open} className="mt-1" />
          {t("findJobs.look.leftOut")}
          <span className="min-w-0 flex-1 text-small font-normal text-ink-muted wrap-anywhere">
            {[count(rows.length, locale), listed(why, language)].join(" · ")}
          </span>
        </button>
      </h2>
      <ul id={id} hidden={!open}>
        {rows.map((row) => (
          <JobRow key={row.job.id} row={row} actions={actions} />
        ))}
      </ul>
    </section>
  );
}
