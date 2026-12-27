// The jobs of a list in their three groups, each with what fits and what is missing in the words
// of its posting. A job the person started has no tick, and one left out says why.
import { CheckboxField, FOCUS, Icon, IconButton } from "@applycalm/ui";
import type { TFunction } from "i18next";
import {
  Check,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  CircleHelp,
  ExternalLink,
  type LucideIcon,
  Minus,
} from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { CHOSEN_MAX, type FoundJob } from "../../shared/find-jobs.ts";
import { count, isolated, listed } from "../format.ts";
import { useLanguage, useLocale } from "../i18n.ts";
import type { ListRow } from "./found-list.ts";

export interface RowActions {
  readonly chosen: readonly string[];
  readonly tick: (job: string) => void;
  readonly openJob: (job: string) => void;
}

interface FactProps {
  readonly icon: LucideIcon;
  readonly iconClass: string;
  /** What the icon means, read aloud. */
  readonly means?: string;
  /** The posting's own words. */
  readonly quote?: string;
  readonly children: ReactNode;
}

function FactLine({ icon, iconClass, means, quote, children }: FactProps) {
  return (
    <p className="flex items-start gap-2 text-small" title={quote}>
      <Icon icon={icon} className={`mt-0.5 ${iconClass}`} />
      {means === undefined ? null : <span className="sr-only">{means}</span>}
      <span className="min-w-0 flex-1 wrap-anywhere">
        <bdi>{children}</bdi>
      </span>
    </p>
  );
}

/** Why a row is left out, in few words, or undefined where the gap says it. */
function reasonOf(t: TFunction, { because }: ListRow): string | undefined {
  if (because === undefined || because === "judged") return undefined;
  if ("wish" in because) return t("findJobs.look.against", { what: isolated(because.wish) });
  const label = isolated(because.label);
  if (because.keep === "only") return t("findJobs.look.only", { label });
  return because.keep === "plus"
    ? t("findJobs.look.plus", { label })
    : t("findJobs.look.out", { label });
}

function Facts({ row }: { readonly row: ListRow }) {
  const { t } = useTranslation();
  const language = useLanguage();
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
          {t("findJobs.look.silent", { what: listed(missing.map(isolated), language) })}
        </FactLine>
      )}
    </>
  );
}

/** Where the job is, or that its application stands already. */
function Tick({ job, actions }: { readonly job: FoundJob; readonly actions: RowActions }) {
  const { t } = useTranslation();
  const title = <bdi className="text-body font-medium wrap-anywhere">{job.title}</bdi>;
  const { chosen, tick } = actions;
  const on = chosen.includes(job.id);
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
        <Icon icon={CircleCheck} className="text-success" />
        {title}
      </span>
      <a
        href={`#workspace/${job.application}`}
        aria-label={t("findJobs.look.startedNamed", { title: isolated(job.title) })}
        className={`ms-6 rounded-chip text-small text-link underline ${FOCUS}`}
      >
        {t("findJobs.look.started")}
      </a>
    </div>
  );
}

function JobRow({ row, actions }: { readonly row: ListRow; readonly actions: RowActions }) {
  const { t } = useTranslation();
  const { job } = row;
  const on = actions.chosen.includes(job.id);
  const about = [job.company, job.place, job.pay === "" ? t("findJobs.look.noPay") : job.pay]
    .filter((part) => part !== "")
    .map(isolated)
    .join(" · ");
  return (
    <li
      data-part="found-job"
      className={`flex items-start gap-2 border-b border-line py-3 ps-4 pe-2 ${on ? "bg-lit" : ""}`}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Tick job={job} actions={actions} />
        <div className="flex flex-col gap-1 ps-6">
          <p className="text-small text-ink-muted wrap-anywhere">{about}</p>
          <Facts row={row} />
        </div>
      </div>
      <IconButton
        icon={ExternalLink}
        name={t("findJobs.look.openJob", { title: isolated(job.title) })}
        onClick={() => actions.openJob(job.id)}
      />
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

/** The jobs left out, folded, each with its reason once the person opens them. */
export function LeftOut({ rows, actions }: Omit<GroupProps, "name">) {
  const { t } = useTranslation();
  const language = useLanguage();
  const locale = useLocale();
  const id = useId();
  const [open, setOpen] = useState(false);
  if (rows.length === 0) return null;
  const why = [...new Set(rows.flatMap((row) => reasonOf(t, row) ?? []))];
  return (
    <section aria-label={t("findJobs.look.leftOut")}>
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className={`flex w-full items-center gap-2 px-4 py-3 text-start text-body font-medium hover:bg-lit ${FOCUS}`}
        >
          <Icon icon={open ? ChevronDown : ChevronRight} pointing={!open} />
          {t("findJobs.look.leftOut")}
          <span className="min-w-0 flex-1 truncate text-small font-normal text-ink-muted">
            {[
              count(rows.length, locale),
              ...(why.length === 0 ? [] : [listed(why, language)]),
            ].join(" · ")}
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
