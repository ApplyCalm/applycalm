// The pane of one search: its head, what it has to say, the one question, the list and its foot.
import { Button } from "@applycalm/ui";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { CHOSEN_MAX, type FoundJob, type Look } from "../../shared/find-jobs.ts";
import type { Settings } from "../../shared/settings.ts";
import { startsWith } from "../../shared/shown-agent.ts";
import { count, isolated } from "../format.ts";
import { useFrameData } from "../frame/frame-data.ts";
import { SaveNotice } from "../frame/SaveNotice.tsx";
import { useLocale } from "../i18n.ts";
import { foundList, type FoundList, ticked } from "./found-list.ts";
import { JobGroup, LeftOut, type RowActions } from "./JobRows.tsx";
import { type LookActions, useLookActions } from "./look-actions.ts";
import { LookHead } from "./LookHead.tsx";
import { Begun, LookNotice } from "./LookNotice.tsx";
import { StartDialog } from "./StartDialog.tsx";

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
  const words = { n: count(many, locale), label: isolated(label) };
  return (
    <section
      aria-labelledby="find-question"
      className="flex flex-col gap-3 rounded-card border border-line bg-raised p-4"
    >
      <h2 id="find-question" className="text-body font-medium">
        {must > 0
          ? t("findJobs.look.asksFor", { count: many, ...words })
          : t("findJobs.look.says", { count: many, ...words })}
      </h2>
      <div className="flex flex-wrap gap-2">
        <Button size="small" onClick={() => answer(label, "out")}>
          {t("findJobs.look.leaveOut", { count: many })}
        </Button>
        <Button size="small" onClick={() => answer(label, "show")}>
          {t("findJobs.look.show", { count: many })}
        </Button>
        {must > 0 && plus > 0 ? (
          <Button size="small" onClick={() => answer(label, "plus")}>
            {t("findJobs.look.onlyPlus")}
          </Button>
        ) : null}
      </div>
    </section>
  );
}

function Trouble({ actions }: { readonly actions: LookActions }) {
  const { t } = useTranslation();
  const { trouble, dismiss } = actions;
  if (trouble === undefined) return null;
  const words = {
    save: t("findJobs.look.saveFailed"),
    open: t("findJobs.look.openFailed"),
    busy: t("findJobs.here.busy"),
  };
  return <SaveNotice onDismiss={dismiss}>{words[trouble]}</SaveNotice>;
}

function Foot({ chosen, onStart }: { readonly chosen: number; readonly onStart: () => void }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const n = count(chosen, locale);
  return (
    <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-line px-4 py-3">
      <p role="status" className="text-small">
        {chosen === 0
          ? t("findJobs.look.choose", { max: count(CHOSEN_MAX, locale) })
          : t("findJobs.look.chosen", { count: chosen, n })}
      </p>
      <Button kind="main" disabled={chosen === 0} aria-haspopup="dialog" onClick={onStart}>
        {chosen === 0
          ? t("findJobs.look.prepareNone")
          : t("findJobs.look.prepare", { count: chosen, n })}
      </Button>
    </footer>
  );
}

// Kept by search, so the ticks are there still when the person comes back from adding a CV.
const keptTicks = new Map<string, readonly string[]>();

/** The jobs the person ticked, and how many applications their last yes made. */
function useChosen(look: Look) {
  const [ticks, showTicks] = useState(keptTicks.get(look.id) ?? []);
  const setTicks = (next: readonly string[]) => {
    keptTicks.set(look.id, next);
    showTicks(next);
  };
  const [made, setMade] = useState<number>();
  // A job whose application started elsewhere meanwhile is no longer chosen.
  const jobs = look.jobs.filter(
    ({ id, application }) => application === null && ticks.includes(id),
  );
  const chosen = jobs.map(({ id }) => id);
  return {
    jobs,
    chosen,
    tick: (job: string) => {
      setMade(undefined);
      setTicks(ticked(chosen, job, look.jobs));
    },
    made,
    setMade,
    began: (applications: number) => {
      setTicks([]);
      setMade(applications);
    },
  };
}

interface GroupsProps {
  readonly list: FoundList;
  /** How many jobs of the page have no link of their own. */
  readonly unlinked: number;
  readonly rows: RowActions;
}

function Groups({ list, unlinked, rows }: GroupsProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  // With none listed, the notice in place of the list says it.
  const total = list.good.length + list.look.length + list.out.length;
  return (
    <>
      <JobGroup name={t("findJobs.look.good")} rows={list.good} actions={rows} />
      <JobGroup name={t("findJobs.look.worth")} rows={list.look} actions={rows} />
      <LeftOut rows={list.out} actions={rows} />
      {unlinked === 0 || total === 0 ? null : (
        <p className="px-4 py-3 text-small text-ink-muted">
          {t("findJobs.look.unlinked", { count: unlinked, n: count(unlinked, locale) })}
        </p>
      )}
    </>
  );
}

interface LookPaneProps {
  readonly look: Look;
  readonly settings: Settings;
  /** Hides the browser's page while the dialog of the yes is open. */
  readonly cover: (covered: boolean) => void;
}

export function LookPane({ look, settings, cover }: LookPaneProps) {
  const { t } = useTranslation();
  const { searches } = useFrameData();
  const list = foundList(look);
  const actions = useLookActions(look, list.unjudged);
  const { jobs, chosen, tick, made, setMade, began } = useChosen(look);
  // The jobs as the person pressed, so one that gets its application meanwhile stays in the question.
  const [asks, setAsks] = useState<readonly FoundJob[]>();
  useEffect(() => {
    cover(asks !== undefined);
    return () => cover(false);
  }, [asks, cover]);
  const rows = { chosen, tick, openJob: actions.openJob };
  const { question } = list;
  return (
    <>
      <LookHead look={look} list={list} actions={actions} />
      <Trouble actions={actions} />
      <div
        aria-label={t("findJobs.look.list")}
        role="group"
        className="min-h-0 flex-1 overflow-y-auto"
      >
        <div className="flex flex-col gap-3 px-4 pt-4 empty:hidden">
          {made === undefined ? null : <Begun made={made} onDismiss={() => setMade(undefined)} />}
          <LookNotice look={look} list={list} settings={settings} actions={actions} />
          {question === undefined ? null : (
            <Question key={question.label} fact={question} answer={actions.answer} />
          )}
        </div>
        <Groups list={list} unlinked={look.unlinked} rows={rows} />
      </div>
      {look.jobs.length === 0 ? null : (
        <Foot chosen={chosen.length} onStart={() => setAsks(jobs)} />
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
