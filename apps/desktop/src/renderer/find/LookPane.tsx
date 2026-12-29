// The pane of one search: its head, what it has to say, the one question, the list and its foot.
import { Button, FOCUS } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { type RefObject, use, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { CHOSEN_MAX, type FoundJob, type Look } from "../../shared/find-jobs.ts";
import { startsWith } from "../../shared/shown-agent.ts";
import { count, isolated } from "../format.ts";
import { useFrameData } from "../frame/frame-data.ts";
import { SaveNotice } from "../frame/SaveNotice.tsx";
import { useSeesLook } from "../frame/visits.ts";
import { useLocale } from "../i18n.ts";
import { SearchWaits } from "../turn/WaitingLinks.tsx";
import type { SettingsState } from "../use-settings.ts";
import { coversList, FindHereContext } from "./find-here.ts";
import { lookHash } from "./find-route.ts";
import { answersTo, foundList, type FoundList, newIn } from "./found-list.ts";
import { FollowedWait } from "./FollowedAsk.tsx";
import { FoundPages } from "./FoundPages.tsx";
import { JobGroup, LeftOut, type RowActions } from "./JobRows.tsx";
import { useFollow } from "./JustFollowed.tsx";
import { JustRefused } from "./JustRefused.tsx";
import { type LookActions, useLookActions } from "./look-actions.ts";
import { ListStopped, MoreJobs } from "./ListEnd.tsx";
import { LookedAgain } from "./LookedAgain.tsx";
import { LookHead } from "./LookHead.tsx";
import { Begun, LookNotice, Unjudged } from "./LookNotice.tsx";
import { NewJobs } from "./NewJobs.tsx";
import { gaveJobs, searchEnded } from "./page-list.ts";
import { SearchNotice } from "./SearchNotice.tsx";
import { StartDialog } from "./StartDialog.tsx";
import { useChosen } from "./use-chosen.ts";
import { WaitingRows } from "./WaitingRows.tsx";

/** What an answer leaves out, in words with its number. */
function answerWords(
  t: TFunction,
  keep: "plus" | "out",
  { count: many, n }: { readonly count: number; readonly n: string },
): string {
  if (keep === "plus") return t("findJobs.look.leaveOutMust", { count: many, n });
  return many === 2
    ? t("findJobs.look.leaveOutBoth")
    : t("findJobs.look.leaveOut", { count: many, n });
}

/** One question about jobs the person may not want, whose answer becomes a chip. */
function Question({
  fact,
  answer,
}: {
  readonly fact: NonNullable<FoundList["question"]>;
  readonly answer: LookActions["answer"];
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { label, count: many, must, plus } = fact;
  // One that welcomes it is no job that asks for it.
  const said = must > 0 ? must : many;
  const words = { n: count(said, locale), label: isolated(label) };
  return (
    <section
      aria-labelledby="find-question"
      className="flex flex-col gap-3 rounded-card border border-line bg-raised p-4"
    >
      <h2 id="find-question" className="text-body font-medium">
        {must > 0
          ? t("findJobs.look.asksFor", { count: said, ...words })
          : t("findJobs.look.says", { count: said, ...words })}
      </h2>
      {must > 0 && plus > 0 ? (
        <p className="text-small text-ink-muted">
          {t("findJobs.look.plusToo", { count: plus, ...words, n: count(plus, locale) })}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {answersTo(fact).map(({ keep, out }) => (
          <Button key={keep} size="small" onClick={() => answer(label, keep)}>
            {keep === "show"
              ? t("findJobs.look.show", { count: many })
              : answerWords(t, keep, { count: out, n: count(out, locale) })}
          </Button>
        ))}
      </div>
    </section>
  );
}

function Trouble({ actions }: { readonly actions: LookActions }) {
  const { t } = useTranslation();
  const { trouble, dismiss } = actions;
  if (trouble === undefined) return null;
  if (typeof trouble === "object")
    return (
      <SaveNotice onDismiss={dismiss}>
        <span className="me-1">{t("findJobs.here.busy")}</span>
        <a href={lookHash(trouble.busy)} className={`rounded-chip text-link underline ${FOCUS}`}>
          {t("findJobs.here.busyOpen")}
        </a>
      </SaveNotice>
    );
  const words = {
    save: t("findJobs.look.saveFailed"),
    open: t("findJobs.look.openFailed"),
    // The way to change them stands in the place of the question.
    noWords: t("findPages.noWords"),
  };
  return <SaveNotice onDismiss={dismiss}>{words[trouble]}</SaveNotice>;
}

interface FootProps {
  readonly chosen: number;
  /** How many the person ticked that were left out since. */
  readonly gone: number;
  readonly onStart: () => void;
}

function Foot({ chosen, gone, onStart }: FootProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const n = count(chosen, locale);
  const picked =
    chosen === CHOSEN_MAX
      ? t("findJobs.look.chosenMost", { n })
      : t("findJobs.look.chosen", { count: chosen, n });
  return (
    <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-line px-4 py-3">
      <div role="status" className="flex min-w-0 flex-col text-small">
        <p>
          {chosen === 0 ? t("findJobs.look.choose", { max: count(CHOSEN_MAX, locale) }) : picked}
        </p>
        {gone === 0 ? null : (
          <p className="text-ink-muted">
            {t("findJobs.look.tickGone", { count: gone, n: count(gone, locale) })}
          </p>
        )}
      </div>
      <Button kind="main" disabled={chosen === 0} aria-haspopup="dialog" onClick={onStart}>
        {chosen === 0
          ? t("findJobs.look.prepareNone")
          : t("findJobs.look.prepare", { count: chosen, n })}
      </Button>
    </footer>
  );
}

interface GroupsProps {
  readonly look: Look;
  readonly list: FoundList;
  readonly rows: RowActions;
}

function Groups({ look, list, rows }: GroupsProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  // With none listed, the notice in place of the list says it.
  const { unlinked, jobs } = look;
  return (
    <>
      <JobGroup name={t("findJobs.look.good")} rows={list.good} actions={rows} />
      <JobGroup name={t("findJobs.look.worth")} rows={list.look} actions={rows} />
      <JobGroup name={t("findJobs.look.open")} rows={list.open} actions={rows} />
      <LeftOut rows={list.out} actions={rows} alone={list.out.length === jobs.length} />
      <MoreJobs look={look} />
      {unlinked === 0 || jobs.length === 0 ? null : (
        <p className="px-4 py-3 text-small text-ink-muted">
          {t("findJobs.look.unlinked", { count: unlinked, n: count(unlinked, locale) })}
        </p>
      )}
    </>
  );
}

interface SaysProps extends Pick<GroupsProps, "look" | "list"> {
  readonly state: SettingsState;
  readonly actions: LookActions;
  /** The new jobs of the listed page read last, if any. */
  readonly gave: ReturnType<typeof gaveJobs>;
  readonly toJobs: () => void;
}

/** What the search has to say over its pages and jobs, and the one question. */
function Says({ look, list, state, actions, gave, toJobs }: SaysProps) {
  const ended = searchEnded(look);
  const { question, unjudged } = list;
  return (
    <div className="flex flex-col gap-3 px-4 pt-4 empty:hidden">
      {ended ? (
        <SearchNotice key={look.endedAt} look={look} state={state} confirm={actions.confirm} />
      ) : (
        <LookNotice look={look} list={list} state={state} actions={actions} />
      )}
      <LookedAgain look={look} list={list} state={state} onSee={toJobs} />
      <ListStopped look={look} openPage={actions.openPage} />
      {ended && unjudged > 0 ? <Unjudged list={list} actions={actions} /> : null}
      {gave === undefined ? null : <NewJobs {...gave} onSee={toJobs} />}
      <FollowedWait look={look} />
      {question === undefined ? null : (
        <Question key={question.label} fact={question} answer={actions.answer} />
      )}
    </div>
  );
}

/** Whether rows in the shape of the list stand for one to come. Pages from before stand there too. */
const waits = ({ stage, jobs, pages }: Look): boolean =>
  jobs.length === 0 && (stage === "reading" || (stage === "searching" && pages.length === 0));

/** Brings the jobs into view on a press, and what a web search says of itself as it says it. */
function useInView({ searched, stage, endedAt, againOf, id }: Look) {
  const scroller = useRef<HTMLDivElement>(null);
  const groups = useRef<HTMLDivElement>(null);
  const opens = use(FindHereContext)?.again === id;
  // Search again stands under the pages, and what comes of it over them. A look again says where it
  // is and what it found there too, at its start and its end alone.
  const at = againOf === null ? undefined : (endedAt ?? "at work");
  const says = searched ? `${stage} ${endedAt ?? ""}` : opens ? "opens" : at;
  useEffect(() => {
    if (says !== undefined) scroller.current?.scrollTo({ top: 0 });
  }, [says]);
  const toJobs = () => {
    groups.current?.scrollIntoView({ block: "start" });
    groups.current?.focus({ preventScroll: true });
  };
  return { scroller, groups, toJobs };
}

/** Gives the keys to the row of the job `id`, or to the list where that row is folded away. */
function focusRow(list: HTMLElement, id: string) {
  const row = [...list.querySelectorAll<HTMLElement>("[data-job]")].find(
    ({ dataset }) => dataset["job"] === id,
  );
  row?.querySelector<HTMLElement>("input, button")?.focus();
  if (!row?.contains(document.activeElement)) list.focus({ preventScroll: true });
}

/**
 * The no to a job, and the line that says what came of the last one. The button of an Undo or of that
 * line goes at its press, so the keys go to the job that came back, or to the list.
 */
function useNo({ jobs }: Look, actions: LookActions, list: RefObject<HTMLElement | null>) {
  const [last, setLast] = useState<{ readonly id: string; readonly shown: boolean }>();
  const undone = useRef<string>(undefined);
  const sayNo: RowActions["sayNo"] = (job, no) => {
    // Its line stays with the Undo until the job is back, as the save can fail.
    setLast((was) => (no ? { id: job, shown: false } : was?.id === job ? was : undefined));
    undone.current = no ? undefined : job;
    actions.sayNo(job, no);
  };
  useEffect(() => {
    const back = jobs.find(({ id, no }) => id === undone.current && !no);
    if (back === undefined || list.current === null) return;
    undone.current = undefined;
    focusRow(list.current, back.id);
  }, [jobs, list]);
  const job = jobs.find(({ id, no }) => no && id === last?.id);
  // Once it was taken back, here or on the phone, there is nothing to say of it.
  if (last !== undefined && last.shown !== (job !== undefined))
    setLast(last.shown ? undefined : { ...last, shown: true });
  const says =
    job === undefined ? null : (
      <JustRefused
        key={job.id}
        job={job}
        onUndo={() => sayNo(job.id, false)}
        onDismiss={() => {
          setLast(undefined);
          undone.current = undefined;
          list.current?.focus({ preventScroll: true });
        }}
      />
    );
  return { sayNo, says };
}

/** What the buttons of the rows do, the lines that say what came of them, and what went wrong. */
function useRows(
  look: Look,
  actions: LookActions,
  {
    groups,
    ...ticks
  }: Pick<RowActions, "chosen" | "tick"> & {
    readonly groups: RefObject<HTMLElement | null>;
  },
) {
  const { t } = useTranslation();
  const { sayNo, says } = useNo(look, actions, groups);
  const following = useFollow(look, (job) => {
    const list = groups.current;
    if (list === null) return;
    if (job === undefined) list.focus({ preventScroll: true });
    else focusRow(list, job);
  });
  const { openJob } = actions;
  const { follow } = following;
  const rows: RowActions = { ...ticks, openJob, sayNo, follow, marked: newIn(look).marked };
  return {
    rows,
    says: (
      <>
        {says}
        {following.says}
      </>
    ),
    trouble:
      following.failed === undefined ? null : (
        <SaveNotice onDismiss={following.dismiss}>
          {following.failed === "follow"
            ? t("employers.followFailed")
            : t("findJobs.look.saveFailed")}
        </SaveNotice>
      ),
  };
}

interface LookPaneProps {
  readonly look: Look;
  readonly state: SettingsState;
  /** Hides the browser's page while the dialog of the yes is open. */
  readonly cover: (covered: boolean) => void;
}

export function LookPane({ look, state, cover }: LookPaneProps) {
  const { settings } = state;
  const { t } = useTranslation();
  const { searches } = useFrameData();
  const list = foundList(look);
  // A press on Look again brought them here, and what waited is still new beside what it finds. The
  // card of a site stands over the list.
  const here = use(FindHereContext);
  useSeesLook(look, here?.again !== look.id && !coversList(here?.asks, look.id));
  const actions = useLookActions(look, list.unjudged);
  const { jobs, chosen, gone, tick, made, setMade, began } = useChosen(look, list);
  // The jobs as the person pressed, so one that gets its application meanwhile stays in the question.
  const [asks, setAsks] = useState<readonly FoundJob[]>();
  useEffect(() => {
    cover(asks !== undefined);
    return () => cover(false);
  }, [asks, cover]);
  const gave = look.stage === "reading" ? undefined : gaveJobs(look);
  const { scroller, groups, toJobs } = useInView(look);
  const { rows, says, trouble } = useRows(look, actions, { chosen, tick, groups });
  return (
    <>
      <LookHead look={look} list={list} actions={actions} />
      <Trouble actions={actions} />
      {trouble}
      <SearchWaits search={look.id} />
      <div
        ref={scroller}
        aria-label={t("findJobs.look.list")}
        role="group"
        className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]"
      >
        <Says {...{ look, list, state, actions, gave, toJobs }} />
        <FoundPages look={look} state={state} />
        {waits(look) ? <WaitingRows /> : null}
        <div ref={groups} tabIndex={-1} className="outline-none">
          <Groups look={look} list={list} rows={rows} />
        </div>
      </div>
      {says}
      {made === undefined ? null : <Begun made={made} onDismiss={() => setMade(undefined)} />}
      {look.jobs.length === 0 ? null : (
        <Foot chosen={chosen.length} gone={gone} onStart={() => setAsks(jobs)} />
      )}
      {asks === undefined ? null : (
        <StartDialog
          search={look.id}
          jobs={asks}
          agent={startsWith(
            settings,
            searches?.find(({ id }) => id === look.id),
          )}
          onClose={() => setAsks(undefined)}
          onStarted={(applications) => {
            setAsks(undefined);
            began(applications);
          }}
        />
      )}
    </>
  );
}
