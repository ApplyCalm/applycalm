// One employer the person follows: its list's state, the words that limit it and its new jobs.
import { Button, CutText, Dot } from "@applycalm/ui";
import { type MouseEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import type { FollowedEmployer } from "../../shared/scout.ts";
import { count, dayMonth, isolated } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { Rows, Section } from "../profile/parts.tsx";
import { StopDialog, WordsDialog } from "./EmployerDialogs.tsx";
import { listState } from "./list-state.ts";

/** How many of an employer's jobs show before the person asks for all of them. */
const SHOWN = 10;

type FoundJob = FollowedEmployer["jobs"][number];

export interface JobActions {
  /** The job whose application is starting, when no other can start. */
  readonly starting: string | undefined;
  readonly onStart: (job: string) => void;
  readonly onDismiss: (job: string) => void;
  readonly onStop: (employer: string) => void;
}

/** Gives the keyboard the same button of a row beside the one about to go, or else the employer's. */
function focusBeside(button: HTMLElement): void {
  const row = button.closest("li");
  const beside = row?.nextElementSibling ?? row?.previousElementSibling;
  const next = beside?.querySelector<HTMLElement>("[data-part=dismiss]");
  (next ?? button.closest("section")?.querySelector("button"))?.focus();
}

const takeFocus = (button: HTMLButtonElement | null): void => button?.focus();

interface JobRowProps {
  readonly job: FoundJob;
  readonly actions: JobActions;
  /** The first job that was hidden takes the keyboard from the button that showed it. */
  readonly focused: boolean;
}

function JobRow({ job, actions, focused }: JobRowProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { id, title, place, foundAt } = job;
  const dismiss = (event: MouseEvent<HTMLButtonElement>) => {
    focusBeside(event.currentTarget);
    actions.onDismiss(id);
  };
  return (
    <li className="flex items-center gap-4 px-4 py-2">
      <div className="flex min-w-0 flex-1 flex-col">
        <CutText text={title} className="text-body font-medium" />
        <span className="flex items-center gap-2 text-small text-ink-muted">
          {place === "" ? null : (
            <>
              <CutText text={place} className="min-w-0" />
              <Dot />
            </>
          )}
          <span className="shrink-0">
            {t("employers.found", { day: dayMonth(new Date(foundAt), locale) })}
          </span>
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button
          ref={focused ? takeFocus : undefined}
          size="small"
          aria-label={t("employers.startNamed", { title: isolated(title) })}
          disabled={actions.starting !== undefined}
          onClick={() => actions.onStart(id)}
        >
          {t("employers.start")}
        </Button>
        <Button
          kind="plain"
          size="small"
          data-part="dismiss"
          aria-label={t("employers.dismissNamed", { title: isolated(title) })}
          onClick={dismiss}
        >
          {t("employers.dismiss")}
        </Button>
      </div>
    </li>
  );
}

function NewJobs({
  employer,
  actions,
}: {
  readonly employer: FollowedEmployer;
  readonly actions: JobActions;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  // The first job "Show all" brought in, once it was pressed.
  const [shownFrom, setShownFrom] = useState<string>();
  const { jobs } = employer;
  if (jobs.length === 0) return null;
  const all = shownFrom !== undefined;
  return (
    <>
      <Rows>
        {(all ? jobs : jobs.slice(0, SHOWN)).map((job) => (
          <JobRow key={job.id} job={job} actions={actions} focused={job.id === shownFrom} />
        ))}
      </Rows>
      {all || jobs.length <= SHOWN ? null : (
        <Button
          kind="plain"
          size="small"
          className="ms-2 mt-1"
          onClick={() => setShownFrom(jobs[SHOWN]?.id)}
        >
          {t("employers.showAll", { number: count(jobs.length, locale) })}
        </Button>
      )}
    </>
  );
}

/** The words that limit the employer's jobs, and how many new ones they leave out. */
function Words({ employer }: { readonly employer: FollowedEmployer }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { words, left } = employer;
  if (words === "") return null;
  return (
    <p className="text-small text-ink-muted">
      {t("employers.only", { words: isolated(words) })}
      {left === 0 ? null : ` ${t("employers.left", { number: count(left, locale) })}`}
    </p>
  );
}

type Asked = "words" | "stop";

interface EmployerButtonsProps {
  readonly employer: FollowedEmployer;
  readonly onAsk: (asked: Asked) => void;
}

/** What the person can change of an employer. Each button's name says whose it is. */
function EmployerButtons({ employer, onAsk }: EmployerButtonsProps) {
  const { t } = useTranslation();
  const named = { name: isolated(employer.name) };
  const limited = employer.words !== "";
  return (
    <div className="flex shrink-0 items-center gap-1">
      <Button
        kind="plain"
        size="small"
        aria-haspopup="dialog"
        aria-label={
          limited ? t("employers.changeWordsNamed", named) : t("employers.addWordsNamed", named)
        }
        onClick={() => onAsk("words")}
      >
        {limited ? t("employers.changeWords") : t("employers.addWords")}
      </Button>
      <Button
        kind="plain"
        size="small"
        aria-haspopup="dialog"
        aria-label={t("employers.stopNamed", named)}
        onClick={() => onAsk("stop")}
      >
        {t("employers.stop")}
      </Button>
    </div>
  );
}

export function EmployerJobs({
  employer,
  actions,
}: {
  readonly employer: FollowedEmployer;
  readonly actions: JobActions;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [asked, setAsked] = useState<Asked>();
  const [openedAt] = useState(() => Date.now());
  const { read, problem } = listState(t, employer, locale, openedAt);
  const close = () => setAsked(undefined);
  // A list that could not be read may hold new jobs, so the page says only why it was not.
  const nothingNew = employer.jobs.length === 0 && employer.readAt !== null && !problem;
  return (
    <Section
      title={isolated(employer.name)}
      action={<EmployerButtons employer={employer} onAsk={setAsked} />}
    >
      <div className="flex flex-col gap-1">
        <p className="text-small text-ink-muted">{read}</p>
        {problem === undefined ? null : <p className="text-small text-attention">{problem}</p>}
        <Words employer={employer} />
        {nothingNew ? (
          <p className="text-body">
            {employer.left === 0 ? t("employers.noNew") : t("employers.noMatch")}
          </p>
        ) : null}
      </div>
      <NewJobs employer={employer} actions={actions} />
      {asked === "words" ? <WordsDialog employer={employer} onClose={close} /> : null}
      {asked === "stop" ? (
        <StopDialog
          employer={employer}
          onClose={close}
          onStop={() => actions.onStop(employer.id)}
        />
      ) : null}
    </Section>
  );
}
