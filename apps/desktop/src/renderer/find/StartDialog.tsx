// The one yes to every chosen job (screen 3 of the approved design): which CV goes with each,
// whether the agent adjusts it, and who gets what. Each application still asks about its
// employer's address before anything is typed.
import { Button, CheckboxField, Dialog, Icon } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { LoaderCircle, Play, RotateCcw } from "lucide-react";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { FoundJob, StartChosen } from "../../shared/find-jobs.ts";
import { shownAgentOf, type StartsWith } from "../../shared/shown-agent.ts";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { latestReads } from "../latest.ts";
import { recipientOf } from "./recipient.ts";
import { jobCvs, type OfferedCv, type Picks } from "./start-cvs.ts";
import { AdjustChoice, NoCvYet, StartCvs } from "./StartCvs.tsx";
import { Turning } from "./Turning.tsx";

interface StartDialogProps {
  readonly search: string;
  readonly jobs: readonly FoundJob[];
  /** The agent a new application of this search starts with. */
  readonly agent: StartsWith;
  readonly onClose: () => void;
  /** Hears how many applications the yes made. */
  readonly onStarted: (made: number) => void;
}

type CvsRead = { readonly cvs: readonly OfferedCv[] } | { readonly failed: true };

async function readCvs(): Promise<CvsRead> {
  try {
    return { cvs: await window.applycalm.listCvs() };
  } catch (error) {
    window.reportError(error);
    return { failed: true };
  }
}

/** The person's CVs, and their pick for each job where they made one. */
function useCvs(search: string, jobs: readonly FoundJob[]) {
  const [read, setRead] = useState<CvsRead>();
  const [picks, setPicks] = useState<Picks>(new Map());
  const reads = useRef(latestReads<CvsRead>(setRead));
  const again = useCallback(() => void reads.current.read(readCvs), []);
  useEffect(() => {
    const latest = latestReads<CvsRead>(setRead);
    reads.current = latest;
    again();
    return () => latest.stop();
  }, [again]);
  const cvs = read && "cvs" in read ? read.cvs : undefined;
  return {
    search,
    cvs,
    failed: read !== undefined && "failed" in read,
    again,
    chosen: jobCvs(jobs, cvs ?? [], picks),
    pick: (job: string, cv: string) => setPicks(new Map([...picks, [job, cv]])),
  };
}

/** Why a press ended early, and how many applications this dialog had started by then. */
interface Trouble {
  readonly kind: "failed" | "cvGone" | "agentChanged";
  readonly made: number;
}

/** The press that starts the chosen jobs, once at a time. */
function useStart(chosen: StartChosen, onStarted: StartDialogProps["onStarted"]) {
  const [starting, setStarting] = useState(false);
  const [trouble, setTrouble] = useState<Trouble>();
  // Those of a press that ended early count with the next one's.
  const made = trouble?.made ?? 0;
  const start = async () => {
    setStarting(true);
    setTrouble(undefined);
    try {
      const result = await window.applycalm.startChosen(chosen);
      if (result.kind === "started") return onStarted(made + result.count);
      setTrouble({ kind: result.kind, made: made + result.count });
    } catch (error) {
      window.reportError(error);
      setTrouble({ kind: "failed", made });
    }
    setStarting(false);
  };
  return { starting, trouble, start };
}

/** Who gets what, and what still waits for the person. */
function toldWords(t: TFunction, agent: StartsWith, many: number) {
  const { name, vendor, byAccount } = recipientOf(t, agent);
  const unnamed = byAccount
    ? t("findJobs.start.codex", { name })
    : t("findJobs.start.settings", { name });
  return [
    vendor === undefined ? unnamed : t("findJobs.start.vendor", { vendor, name }),
    t("findJobs.start.each", { count: many }),
    t("findJobs.start.submit", { count: many }),
  ].join(" ");
}

function useTroubleWords(trouble: Trouble | undefined) {
  const { t } = useTranslation();
  const locale = useLocale();
  if (trouble === undefined) return null;
  if (trouble.kind === "failed") return t("findJobs.start.failed");
  const { kind, made } = trouble;
  const n = count(made, locale);
  if (kind === "cvGone")
    return made === 0
      ? t("findJobs.start.cvGone")
      : t("findJobs.start.cvGoneMidway", { count: made, n });
  return made === 0
    ? t("findJobs.start.agentChanged")
    : t("findJobs.start.agentChangedMidway", { count: made, n });
}

function StartTrouble({ trouble }: { readonly trouble: Trouble | undefined }) {
  return (
    <p role="alert" className="text-small text-danger empty:hidden">
      {useTroubleWords(trouble)}
    </p>
  );
}

/** The CVs could not be read, so none can be shown to say yes to. */
function CvsUnread({ again }: { readonly again: () => void }) {
  const { t } = useTranslation();
  return (
    <div role="alert" className="flex flex-col items-start gap-2">
      <p className="text-small text-danger">{t("findJobs.start.cvsFailed")}</p>
      <Button size="small" icon={RotateCcw} onClick={again}>
        {t("findJobs.tryAgain")}
      </Button>
    </div>
  );
}

interface CvPartProps {
  readonly read: ReturnType<typeof useCvs>;
  readonly many: number;
  readonly adjust: boolean;
  readonly disabled: boolean;
  readonly onAdjust: (adjust: boolean) => void;
}

/** The CV of each job, or what to do without one. */
function CvPart({ read, many, adjust, disabled, onAdjust }: CvPartProps) {
  const { t } = useTranslation();
  const { search, cvs, failed, again, chosen, pick } = read;
  if (failed) return <CvsUnread again={again} />;
  if (cvs === undefined)
    return (
      <p role="status" className="flex items-center gap-2 text-small text-ink-muted">
        <Turning />
        {t("findJobs.start.cvsLoading")}
      </p>
    );
  if (cvs.length === 0) return <NoCvYet search={search} />;
  return (
    <>
      <StartCvs chosen={chosen} cvs={cvs} disabled={disabled} onPick={pick} />
      <AdjustChoice many={many} adjust={adjust} disabled={disabled} onChange={onAdjust} />
    </>
  );
}

interface AnswersProps {
  readonly cancel: RefObject<HTMLButtonElement | null>;
  readonly starting: boolean;
  /** Whether each job has a CV to go with. */
  readonly ready: boolean;
  readonly onClose: () => void;
  readonly onStart: () => void;
}

function Answers({ cancel, starting, ready, onClose, onStart }: AnswersProps) {
  const { t } = useTranslation();
  return (
    <>
      <Button ref={cancel} disabled={starting} onClick={onClose}>
        {t("findJobs.start.cancel")}
      </Button>
      {starting ? (
        <Button kind="main" disabled aria-busy>
          <Icon icon={LoaderCircle} className="animate-spin motion-reduce:animate-none" />
          {t("findJobs.start.starting")}
        </Button>
      ) : (
        <Button kind="main" icon={Play} pointing disabled={!ready} onClick={onStart}>
          {t("findJobs.start.yes")}
        </Button>
      )}
    </>
  );
}

export function StartDialog({ search, jobs, agent, onClose, onStarted }: StartDialogProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const cancel = useRef<HTMLButtonElement>(null);
  const [adjust, setAdjust] = useState(true);
  const [goOn, setGoOn] = useState(true);
  const read = useCvs(search, jobs);
  const { again } = read;
  const rows = read.chosen;
  const ask = {
    search,
    jobs: rows.map(({ job, cv }) => ({ job: job.id, cv: cv.id })),
    adjust,
    goOn,
    to: shownAgentOf(agent),
  };
  const { starting, trouble, start } = useStart(ask, onStarted);
  useEffect(() => {
    if (trouble?.kind === "cvGone") again();
  }, [trouble, again]);
  const many = jobs.length;
  return (
    <Dialog
      open
      narrow
      onClose={() => {
        if (!starting) onClose();
      }}
      focusFirst={cancel}
      title={t("findJobs.start.title", { count: many, n: count(many, locale) })}
      description={many > 1 ? t("findJobs.start.inTurn") : undefined}
      footer={
        <Answers
          cancel={cancel}
          starting={starting}
          ready={rows.length > 0}
          onClose={onClose}
          onStart={() => void start()}
        />
      }
    >
      <CvPart read={read} many={many} adjust={adjust} disabled={starting} onAdjust={setAdjust} />
      {read.cvs?.length === 0 ? null : (
        <>
          <CheckboxField
            label={t("findJobs.start.goOn")}
            checked={goOn}
            disabled={starting}
            onCheckedChange={setGoOn}
          />
          <p className="text-small text-ink-muted">{toldWords(t, agent, many)}</p>
        </>
      )}
      <StartTrouble trouble={trouble} />
    </Dialog>
  );
}
