// The cards of one application of the other computer: what the person can answer from here, where
// its agent stands, and what they do at that computer.
import { Button, ConfirmDialog, FieldSet, Icon } from "@applycalm/ui";
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import { needLines } from "@applycalm/core/phone-link/need-lines";
import { lineRows } from "@applycalm/core/phone-side/line-rows";
import type { OpenJob } from "@applycalm/core/phone-side/open-job";
import {
  asApplied,
  maySent,
  quiet,
  sendsAgain,
  settles,
  stopped,
  waitsNow,
  workOf,
} from "@applycalm/core/phone-side/waits";
import {
  CircleAlert,
  CircleCheck,
  CirclePause,
  ListOrdered,
  LoaderCircle,
  type LucideIcon,
  Monitor,
  Play,
  RotateCcw,
  Square,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PairedComputer } from "../../shared/other-computer.ts";
import { useLocale } from "../i18n.ts";
import { useNowToday } from "../use-now-until.ts";
import { CARD, HEADING } from "../workspace/Cards.tsx";
import { Said } from "../workspace/EndLine.tsx";
import { QuestionCard } from "../workspace/QuestionCard.tsx";
import { SiteCard } from "../workspace/SiteCard.tsx";
import { questionItem, siteItem } from "./card-items.ts";
import { appliedStill } from "./held.ts";
import { limitWords, lineWord, needWord, startWord, thereWords, whyWord } from "./other-words.ts";

interface OfJob {
  readonly job: PhoneJob;
  readonly open: OpenJob;
  /** What the other computer is called inside a sentence. */
  readonly computer: string;
}

interface InTheLine extends OfJob {
  /** The line of AI work there, once the computer told it. */
  readonly line: PairedComputer["line"];
}

interface JobCardsProps extends InTheLine {
  /** What shows is from before the connection was lost. */
  readonly old: boolean;
  /** A press is on its way. */
  readonly sending: boolean;
}

interface StandProps {
  readonly icon: LucideIcon;
  readonly tone: string;
  readonly title: string;
  readonly children?: ReactNode;
}

/** The mark of what goes on. */
const TURNING = {
  icon: LoaderCircle,
  tone: "animate-spin text-link motion-reduce:animate-none",
} as const;

/** What a card says first, beside its mark. */
function Title({ icon, tone, title }: Omit<StandProps, "children">) {
  return (
    <h3 className={`flex items-start gap-2 ${HEADING}`}>
      <Icon icon={icon} className={`mt-1 ${tone}`} />
      <span className="min-w-0 text-pretty">{title}</span>
    </h3>
  );
}

/** A card that says where the application stands, and what the person can do about it. */
function Stand({ children, ...title }: StandProps) {
  return (
    <article className={`${CARD} flex flex-col items-start gap-3`}>
      <Title {...title} />
      {children}
    </article>
  );
}

const Words = ({ children }: { readonly children: string }) => (
  <p className="text-body text-pretty">{children}</p>
);

/** What the person did themselves is no fault of the agent. */
const BY_PERSON: readonly string[] = ["byPerson", "tookControl", "otherApplication"];
const SIGNED_OUT: readonly string[] = ["signedOut", "cliSignedOut"];

function stopMark(reason: string | undefined) {
  if (reason === undefined) return { icon: CirclePause, tone: "text-ink-muted" };
  return BY_PERSON.includes(reason)
    ? { icon: Square, tone: "text-ink-muted" }
    : { icon: CircleAlert, tone: "text-attention" };
}

/** When the usage limit resets, which the card says anew as the time comes. */
function Limit({ job: { ended, retry }, computer }: OfJob) {
  const { t } = useTranslation();
  const locale = useLocale();
  const resetsAt = ended?.resetsAt;
  const now = useNowToday(resetsAt === undefined ? undefined : new Date(resetsAt));
  return (
    <Words>{limitWords(t, { resetsAt, now, locale, canRetry: retry !== null, computer })}</Words>
  );
}

/** The agent stopped, or its next step has not begun: why, what it said, and Try again. */
function Stopped(props: OfJob) {
  const { job, open, computer } = props;
  const { application, ended, retry } = job;
  const { t } = useTranslation();
  const reason = ended?.reason;
  const signedOut = reason !== undefined && SIGNED_OUT.includes(reason);
  return (
    <Stand {...stopMark(reason)} title={whyWord(t, reason ?? null, computer)}>
      {ended?.said === undefined ? null : <Said by={t("run.ended.agentSaid")} said={ended.said} />}
      {signedOut ? (
        <Words>
          {retry === null ? t("other.signInThere", { computer }) : t("other.signIn", { computer })}
        </Words>
      ) : null}
      {reason === "usageLimit" ? <Limit {...props} /> : null}
      {retry === null || retry.searchModel === null ? null : (
        <p className="text-small text-pretty text-ink-muted">
          {t("run.searchRetry", { model: retry.searchModel })}
        </p>
      )}
      {sendsAgain(job) ? (
        <p className="text-small text-pretty text-ink-muted">
          {ended === null ? t("cv.unansweredGoOn") : t("cv.unansweredTryAgain")}
        </p>
      ) : null}
      {retry === null ? null : (
        <Button
          kind="main"
          icon={ended === null ? Play : RotateCcw}
          onClick={() =>
            void open.press({
              name: "tryJobAgain",
              input: { application, searchModel: retry.searchModel },
            })
          }
        >
          {ended === null ? t("run.continue") : t("run.tryAgain")}
        </Button>
      )}
    </Stand>
  );
}

/** Its next turn waits in the line there. The person can start it, or take it out of the line. */
function InLine({ job: { application }, open, line }: InTheLine) {
  const { t } = useTranslation();
  const locale = useLocale();
  const row = line && lineRows(line).find((one) => one.application === application);
  return (
    <Stand
      icon={ListOrdered}
      tone="text-ink-muted"
      title={row === undefined ? t("line.waits") : lineWord(t, row, locale)}
    >
      {row?.room === false ? <Words>{t("other.noRoom")}</Words> : null}
      <div className="flex flex-wrap gap-2">
        {/* The first in the line starts by itself, so nothing is offered for it. */}
        {row?.starts === undefined ? null : (
          <Button
            icon={Play}
            onClick={() => void open.press({ name: "startWaiting", input: application })}
          >
            {startWord(t, row.starts)}
          </Button>
        )}
        <Button
          onClick={() => void open.press({ name: "stopJob", input: { application, inLine: true } })}
        >
          {t("line.remove")}
        </Button>
      </div>
    </Stand>
  );
}

/** The agent at work there, and Stop once there is a turn to stop. */
function Working({ job, open }: OfJob) {
  const { application, turn } = job;
  const { t } = useTranslation();
  const words = {
    onComputer: t("waiting.working"),
    revising: t("other.revising"),
    starting: t("other.starting"),
    working: t("frame.signs.agentWorks"),
  };
  return (
    <article className={`${CARD} flex flex-wrap items-center justify-between gap-3`}>
      <Title {...TURNING} title={words[workOf(job)]} />
      {turn === null ? null : (
        <Button
          icon={Square}
          onClick={() => void open.press({ name: "stopJob", input: { application, turnId: turn } })}
        >
          {t("composer.stop")}
        </Button>
      )}
    </article>
  );
}

interface Marks extends OfJob {
  /** What shows is from before the connection was lost. */
  readonly old: boolean;
  /** The other computer took it as applied. */
  readonly onApplied: () => void;
}

/** Mark as applied, which asks first, as it closes the page there. */
function MarkApplied({ job: { application }, open, computer, old, onApplied }: Marks) {
  const { t } = useTranslation();
  const [asks, setAsks] = useState(false);
  // Nothing can be sent now, so the question goes. The page says why.
  if (asks && old) setAsks(false);
  return (
    <>
      <Button onClick={() => setAsks(true)}>{t("workspace.markApplied")}</Button>
      <ConfirmDialog
        open={asks}
        onOpenChange={setAsks}
        title={t("other.applied.ask")}
        confirm={t("workspace.markApplied")}
        confirmKind="main"
        cancel={t("commands.cancel")}
        onConfirm={() => {
          setAsks(false);
          void open.press(asApplied(application)).then((took) => took && onApplied());
        }}
      >
        <p>{t("other.applied.help", { computer })}</p>
      </ConfirmDialog>
    </>
  );
}

/** What the person goes on with at the other computer, and whether they sent its form there. */
function There(props: Marks) {
  const { job, computer } = props;
  const { t } = useTranslation();
  const may = maySent(job, false);
  const site = job.maybeSent?.site;
  const there = may === "alone" ? undefined : thereWords(t, job, computer);
  const waits = waitsNow(job);
  const [line] =
    waits === null
      ? []
      : needLines({ ...job, kind: waits, key: "", ...(job.made && { made: job.made }) });
  return (
    <>
      {may === undefined || site === undefined ? null : (
        <Stand icon={CircleAlert} tone="text-attention" title={t("other.maybeSent")}>
          <Words>{t("other.sentThere", { site, computer })}</Words>
          <MarkApplied {...props} />
        </Stand>
      )}
      {there === undefined ? null : (
        <Stand
          icon={Monitor}
          tone="text-ink-muted"
          title={line === undefined ? t("other.needs.there") : needWord(t, line)}
        >
          <Words>{there}</Words>
          {waits === "ready" && may === undefined ? <MarkApplied {...props} /> : null}
        </Stand>
      )}
    </>
  );
}

/** Nothing waits and nothing is under way, or the person just marked it as applied. */
function Quiet({ applied, computer }: Pick<OfJob, "computer"> & { readonly applied: boolean }) {
  const { t } = useTranslation();
  return (
    <Stand
      icon={CircleCheck}
      tone="text-success"
      title={applied ? t("status.applied") : t("other.quiet")}
    >
      <Words>{applied ? t("other.applied.done", { computer }) : t("other.quietHelp")}</Words>
    </Stand>
  );
}

/**
 * A card for each thing of the application, the ones that wait for the person first. A press waits
 * for the one before and for the connection. What the person writes does not.
 */
export function JobCards({ line, old, sending, ...props }: JobCardsProps) {
  const { job, computer } = props;
  const { t } = useTranslation();
  const isQuiet = quiet(job);
  const [marked, setMarked] = useState({ applied: false, quiet: isQuiet });
  const stands = appliedStill(marked, isQuiet);
  if (stands !== marked) setMarked(stands);
  const atWork = job.busy && job.inLine !== true;
  return (
    <>
      <FieldSet off={sending}>
        {job.questions.map((asked) => (
          <QuestionCard key={asked.number} item={questionItem(asked)} />
        ))}
      </FieldSet>
      <FieldSet off={old || sending}>
        {job.site === null ? null : <SiteCard key={job.site.asked} item={siteItem(job.site)} />}
        {stopped(job) ? <Stopped {...props} /> : null}
        {job.inLine === true ? <InLine {...props} line={line} /> : null}
        {atWork ? <Working {...props} /> : null}
        <There
          {...props}
          old={old}
          onApplied={() => setMarked({ applied: true, quiet: isQuiet })}
        />
        {settles(job) ? <Stand {...TURNING} title={t("other.settles")} /> : null}
        {isQuiet ? <Quiet applied={stands.applied} computer={computer} /> : null}
      </FieldSet>
    </>
  );
}
