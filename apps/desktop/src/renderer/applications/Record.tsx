import type { TFunction } from "i18next";
import { FileText, SquarePen } from "lucide-react";
import { useCallback, useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PrintableCv } from "@applycalm/resume-engine/print";
import { CvPdfDialog } from "../cvs/CvPdfDialog.tsx";
import { BlankSheet, Sheet } from "../cvs/Sheet.tsx";
import { whoseWord } from "../cv-file.ts";
import { dayMonth, minutesLong } from "../format.ts";
import { useLocale } from "../i18n.ts";
import type { Kept, RecordEvent, Status } from "../preview/model.ts";
import { Button, ContentText, Dot, Icon, PAGE_ICON } from "@applycalm/ui";
import { StatusMenu } from "../workspace/AgentHeader.tsx";
import { NextWaiting } from "../turn/WaitingLinks.tsx";
import { cvVersion, Facts } from "../workspace/Facts.tsx";
import { PageLink } from "../workspace/PageLink.tsx";
import { statusWord } from "../workspace/words.ts";
import { closedBeforeApplying } from "./closed-posting.ts";
import { Crumbs } from "./Crumbs.tsx";
import { FamilyList } from "./FamilyList.tsx";
import { FollowUp } from "./FollowUp.tsx";
import { justApplied } from "./just-applied.ts";
import { atWork } from "./live-record.ts";
import { PostingMark } from "./PostingMark.tsx";
import { Organize, type ThreadActions } from "./Organize.tsx";
import { Recording, type RecordingCalls } from "./Recording.tsx";
import { Section } from "./Section.tsx";
import { Workers } from "./Workers.tsx";

function eventWord(t: TFunction, event: RecordEvent): string {
  if (event.kind === "saved") return t("record.saved");
  if (event.kind === "applied")
    return event.site === undefined
      ? t("record.applied")
      : t("record.appliedByItself", { site: event.site });
  return t("record.moved", { status: statusWord(t, event.to) });
}

/** Where a record reads the CV its application sent, and whether it opens with the CV shown. */
export interface SavedCv {
  /** The CV as it printed, by its application's id. A caller keeps it the same function. */
  readonly read: (application: string) => Promise<PrintableCv>;
  /** Reveals the saved resume.pdf file in the system file manager (live records only). */
  readonly showFile?: (application: string) => Promise<void>;
  /** Reads the saved resume.pdf's bytes, for the PDF viewer (live records only). */
  readonly readPdf?: (application: string) => Promise<Uint8Array>;
  readonly shown: boolean;
}

type Read = { readonly printable: PrintableCv } | { readonly failed: true };

/** The CV application `application` sent, read once, and drawn as it printed. */
function SavedSheet({
  application,
  name,
  read,
}: {
  readonly application: string;
  readonly name: string;
  readonly read: SavedCv["read"];
}) {
  const [saved, setSaved] = useState<Read | undefined>(undefined);
  useEffect(() => {
    let open = true;
    const load = async () => {
      try {
        const printable = await read(application);
        if (open) setSaved({ printable });
      } catch (error) {
        // The sheet says the CV could not be shown. The cause goes to the console.
        console.error(error);
        if (open) setSaved({ failed: true });
      }
    };
    void load();
    return () => {
      open = false;
    };
  }, [application, read]);
  if (saved === undefined || "failed" in saved) return <BlankSheet failed={saved !== undefined} />;
  return <Sheet printable={saved.printable} name={name} />;
}

interface SavedPdf {
  readonly application: string;
  readonly file: string;
  readonly readPdf: NonNullable<SavedCv["readPdf"]>;
}

/** Open the PDF, and the dialog it opens over the record with the saved PDF in T3 Code's viewer. */
function PdfButton({ application, file, readPdf }: SavedPdf) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const read = useCallback(() => readPdf(application), [readPdf, application]);
  return (
    <>
      <Button kind="plain" size="small" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {t("record.openCvPdf")}
      </Button>
      <CvPdfDialog open={open} onClose={() => setOpen(false)} name={file} read={read} />
    </>
  );
}

function SentActions({
  drawn,
  shown,
  sheet,
  onToggle,
  onShowFile,
  pdf,
}: {
  /** False for the person's own file, of which the app draws nothing. */
  readonly drawn: boolean;
  readonly shown: boolean;
  readonly sheet: string;
  readonly onToggle: () => void;
  readonly onShowFile: (() => void) | undefined;
  readonly pdf: SavedPdf | undefined;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center gap-2">
      {drawn ? (
        <Button
          kind="plain"
          size="small"
          aria-expanded={shown}
          aria-controls={sheet}
          onClick={onToggle}
        >
          {shown ? t("record.hideCv") : t("record.showCv")}
        </Button>
      ) : null}
      {pdf === undefined || !drawn ? null : <PdfButton {...pdf} />}
      {onShowFile === undefined ? null : (
        <Button kind="plain" size="small" onClick={onShowFile}>
          {t("record.showCvFile")}
        </Button>
      )}
    </div>
  );
}

/** The file sent, whose it is and the CV it came from. The person's own file has no version. */
function SentLine({ cv }: { readonly cv: NonNullable<Kept["cv"]> }) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <p className="flex min-w-0 gap-2 text-body">
      <Icon icon={FileText} className={`mt-1 ${PAGE_ICON.pink}`} />
      <span className="flex min-w-0 flex-col">
        {/* Lines of a long name start at the page's start edge. Chromium has no other name for it. */}
        <bdi dir="ltr" className="wrap-anywhere [text-align:-webkit-match-parent]">
          {cv.file}
        </bdi>
        <span className="flex flex-wrap items-center gap-x-2 text-small text-ink-muted">
          <span>{whoseWord(t, cv.whose)}</span>
          <Dot />
          <span data-cv-version="" className="min-w-0 wrap-anywhere">
            {cv.whose === "own" ? <bdi>{cv.name}</bdi> : cvVersion(t, cv, locale)}
          </span>
        </span>
      </span>
    </p>
  );
}

function Sent({ kept, savedCv }: { readonly kept: Kept; readonly savedCv: SavedCv | undefined }) {
  const { t } = useTranslation();
  const sheet = useId();
  const [shown, setShown] = useState(savedCv?.shown === true && kept.cv?.whose !== "own");
  // The sheet is drawn the first time it is shown, and kept while hidden, so it is drawn once.
  const [asked, setAsked] = useState(shown);
  const [fileFailed, setFileFailed] = useState(false);
  if (kept.cv === undefined) return null;
  const openFile =
    savedCv?.showFile === undefined
      ? undefined
      : () => {
          setFileFailed(false);
          void savedCv.showFile?.(kept.id).catch((error) => {
            console.error(error);
            setFileFailed(true);
          });
        };
  return (
    <Section title={atWork(kept.status) ? t("fit.cv") : t("record.cvSent")}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <SentLine cv={kept.cv} />
        {savedCv === undefined ? null : (
          <SentActions
            drawn={kept.cv.whose !== "own"}
            shown={shown}
            sheet={sheet}
            onToggle={() => {
              setShown(!shown);
              setAsked(true);
            }}
            onShowFile={openFile}
            pdf={
              savedCv.readPdf === undefined || !kept.cv.file.endsWith(".pdf")
                ? undefined
                : { application: kept.id, file: kept.cv.file, readPdf: savedCv.readPdf }
            }
          />
        )}
      </div>
      {fileFailed ? (
        <p role="alert" className="text-small text-danger">
          {t("record.showCvFileFailed")}
        </p>
      ) : null}
      <div id={sheet} hidden={!shown}>
        {savedCv === undefined || !asked ? null : (
          <SavedSheet application={kept.id} name={kept.cv.file} read={savedCv.read} />
        )}
      </div>
    </Section>
  );
}

/** The applications for the same job, once there is more than one. */
function SameJob({ kept }: { readonly kept: Kept }) {
  const { t } = useTranslation();
  if (kept.forks === undefined || kept.forks.members.length < 2) return null;
  return (
    <Section title={t("fork.family")}>
      <FamilyList id={kept.id} forks={kept.forks} />
    </Section>
  );
}

function Answers({ kept }: { readonly kept: Kept }) {
  const { t } = useTranslation();
  if (kept.answers.length === 0) return null;
  return (
    <Section title={t("record.answers")}>
      <dl className="flex flex-col gap-3">
        {kept.answers.map(({ question, answer }) => (
          <div key={question} className="flex flex-col gap-1">
            <dt>
              <ContentText className="text-small text-ink-muted">{question}</ContentText>
            </dt>
            <dd>
              <ContentText className="text-body">{answer}</ContentText>
            </dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

/** The job description as it was saved, in its own language. */
function Job({ kept }: { readonly kept: Kept }) {
  const { t } = useTranslation();
  if (kept.job === undefined) return null;
  return (
    <Section title={t("record.job")}>
      <div lang={kept.job.language} className="flex flex-col gap-2">
        {kept.job.text.map((paragraph, at) => (
          // A posting may say one line twice, so its place keeps each key apart.
          <ContentText key={`${at} ${paragraph}`} className="text-body">
            {paragraph}
          </ContentText>
        ))}
      </div>
    </Section>
  );
}

/** What happened, by day: the record's events, and the day its posting closed. */
function Activity({ kept }: { readonly kept: Kept }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const closed =
    kept.postingClosed === undefined
      ? []
      : [{ at: kept.postingClosed, words: t("record.postingClosed") }];
  const lines = [
    ...kept.events.map((event) => ({ at: event.at, words: eventWord(t, event) })),
    ...closed,
  ].toSorted((a, b) => a.at.getTime() - b.at.getTime());
  return (
    <Section title={t("record.activity")}>
      <ol className="flex flex-col gap-1 text-small">
        {lines.map((line, at) => (
          // Two moves can have one time.
          <li key={`${at} ${line.at.getTime()}`} className="flex gap-3">
            <span className="w-16 shrink-0 text-ink-muted tabular-nums">
              {dayMonth(line.at, locale)}
            </span>
            <span>{line.words}</span>
          </li>
        ))}
      </ol>
      {kept.activeMinutes === undefined ? null : (
        <p className="text-small text-ink-muted">
          {t("record.active", { time: minutesLong(kept.activeMinutes, locale) })}
        </p>
      )}
    </Section>
  );
}

interface PartsProps {
  readonly kept: Kept;
  /** Where the record reads the CV it sent, which it shows when the person asks. */
  readonly savedCv?: SavedCv | undefined;
  /** Where the record reads the recording of its tab (live records only). */
  readonly recording?: RecordingCalls | undefined;
}

/** What the record keeps, each part under its title and left out while there is nothing in it. */
function Parts({ kept, savedCv, recording }: PartsProps) {
  const { t } = useTranslation();
  return (
    <div className="flex max-w-2xl flex-col gap-6 px-6 py-6">
      <SameJob kept={kept} />
      <Sent kept={kept} savedCv={savedCv} />
      <Answers kept={kept} />
      <Job kept={kept} />
      <Activity kept={kept} />
      {recording === undefined ? null : <Recording application={kept.id} calls={recording} />}
      {kept.workers === undefined ? null : (
        <Section title={t("record.workers")}>
          <Workers workers={kept.workers} />
        </Section>
      )}
    </div>
  );
}

/** Where an application is that the person just marked as applied, and what comes next. */
function JustApplied({ kept: { id, status } }: { readonly kept: Kept }) {
  const { t } = useTranslation();
  const [moved] = useState(() => justApplied.is(id));
  useEffect(() => () => justApplied.over(id), [id]);
  if (!moved || status !== "applied") return null;
  return (
    <div data-part="just-applied" className="flex flex-col items-start gap-2">
      <p role="status" className="max-w-2xl text-small text-pretty text-ink-muted">
        {t("record.appliedNext")}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <NextWaiting after={id} />
        <PageLink icon={SquarePen} to="workspace/new" words={t("feed.another")} />
      </div>
    </div>
  );
}

/**
 * The record of an application that is not in progress. Its status, its place in the list and its
 * reminder can change here. What was sent cannot (DESIGN.md, The record of an application).
 */
export function ApplicationRecord({
  kept,
  onMove,
  savedCv,
  recording,
  threadActions,
  shownSearch,
}: PartsProps & {
  /** Moves the application to the status the person chose in "Move to". */
  readonly onMove?: ((status: Status) => void) | undefined;
  /** Live-only Pin, Settle, Snooze and Delete controls for this application. */
  readonly threadActions?: ThreadActions | undefined;
  /** The job search the page shows, which its title names. */
  readonly shownSearch?: string | undefined;
}) {
  const id = useId();
  return (
    <section
      data-part="record"
      aria-labelledby={id}
      className="min-h-0 min-w-0 flex-1 page-scroll overflow-y-auto"
    >
      <header className="flex flex-col gap-3 border-b border-line px-6 pt-4 pb-4">
        <div className="min-w-0">
          <Crumbs {...kept} named={shownSearch} />
          <h2 id={id} className="text-title leading-snug font-medium">
            <bdi>{kept.role}</bdi>
          </h2>
          <p className="flex flex-wrap items-center gap-x-2 text-small text-ink-muted">
            {kept.company === "" ? null : <bdi>{kept.company}</bdi>}
            {kept.site === undefined ? null : (
              <>
                {kept.company === "" ? null : <Dot />}
                <bdi dir="ltr">{kept.site}</bdi>
              </>
            )}
          </p>
        </div>
        {/* At the start of its own row, as in the Workspace, so it sits in the same place in both languages. */}
        <div className="flex flex-wrap items-center gap-3">
          <StatusMenu status={kept.status} onMove={onMove} />
          {closedBeforeApplying(kept) ? <PostingMark /> : null}
          {threadActions === undefined ? null : <Organize job={kept} actions={threadActions} />}
        </div>
        <JustApplied kept={kept} />
        <FollowUp actions={threadActions?.followUp} />
        <Facts application={kept} />
      </header>
      <Parts kept={kept} savedCv={savedCv} recording={recording} />
    </section>
  );
}
