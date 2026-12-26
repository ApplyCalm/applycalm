import { Switch } from "@base-ui/react/switch";
import { FileCheck, RotateCw, Send } from "lucide-react";
import { Fragment, useId, useRef, useState } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { type Direction, directionOf } from "../../shared/settings.ts";
import { clock } from "../format.ts";
import { useLanguage, useLocale } from "../i18n.ts";
import type { CvLine, FeedItem } from "../preview/model.ts";
import { CommentButton, LineComment } from "./CvComment.tsx";
import { ApprovedFile, CvFile } from "./CvFile.tsx";
import { type CvKeep, useCvKeep } from "./cv-keep.ts";
import { BringBackRow, BroughtRow, ChooseAnother } from "./ForkCvRow.tsx";
import { lineDirection } from "@applycalm/resume-engine/line-direction";
import { Button, FOCUS } from "@applycalm/ui";

type CvItem = Extract<FeedItem, { kind: "cv" }>;
type Change = NonNullable<CvLine["change"]>;

const ADDED = "underline decoration-success decoration-2 underline-offset-4";
const REMOVED = "text-danger line-through decoration-danger";
// A line the person dropped is quieter, and still struck, so the page shows what was offered.
const DROPPED = "text-ink-muted line-through decoration-line-strong";
// A line in another language than its CV's runs in its own direction (lineDirection) and starts at
// the sheet's start edge. Chromium knows match-parent only by its -webkit- name.
const OWN = "[text-align:-webkit-match-parent]";

// What the main process puts between an entry's organisation, title and years.
const PART = " · ";

/** A section's heading, each part of it in its own direction, in the sheet's order. */
function Heading({ text, sheet }: { readonly text: string; readonly sheet: Direction }) {
  return text.split(PART).map((part, at) => (
    // The parts of one heading never move, so a part's place names it.
    <Fragment key={`${at} ${part}`}>
      {at === 0 ? "" : PART}
      <bdi dir={lineDirection(part, sheet)}>{part}</bdi>
    </Fragment>
  ));
}

/** How a line is laid out: as a block or inline, on a sheet that runs `sheet`. */
interface Laid {
  readonly lay: string;
  readonly sheet: Direction;
}

/** A line of the CV on a sheet that runs `sheet`. */
interface Shown {
  readonly line: CvLine;
  readonly sheet: Direction;
}

/** The line a change offers: an insertion while it is kept, and a struck line once dropped. */
function Offered({ text, kept, lay, sheet }: Laid & { text: string; kept: boolean }) {
  const { t } = useTranslation();
  const language = useLanguage();
  // no-underline would take a dropped line's strike away too, so only a kept line has it.
  if (kept) {
    return (
      <ins dir={lineDirection(text, sheet)} className={`${lay} no-underline ${ADDED} ${OWN}`}>
        {text}
      </ins>
    );
  }
  // Nothing is inserted, and a strike says nothing aloud, so the line says that it is dropped.
  // The word is the app's own, as the note below is, and no part of the line to copy.
  const after = ` ${text}`;
  return (
    <span dir={lineDirection(text, sheet)} className={`${lay} ${DROPPED} ${OWN}`}>
      <span lang={language} dir={directionOf(language)} className="sr-only select-none">
        {t("cv.droppedLine")}
      </span>
      {after}
    </span>
  );
}

function Marked({ line, change, sheet }: Shown & { readonly change: Change }) {
  if (change.kind === "added") {
    return <Offered text={line.text} kept={change.kept} lay="" sheet={sheet} />;
  }
  // A line that stays in the CV reads plain: the one a dropped removal or a dropped rewrite leaves.
  const Old = change.kept ? "del" : "span";
  const removed = change.kept ? REMOVED : "";
  if (change.kind === "removed") {
    return (
      <Old dir={lineDirection(line.text, sheet)} className={removed}>
        {line.text}
      </Old>
    );
  }
  return (
    <>
      <Old dir={lineDirection(line.was ?? "", sheet)} className={`block ${removed} ${OWN}`}>
        {line.was}
      </Old>
      <Offered text={line.text} kept={change.kept} lay="block" sheet={sheet} />
    </>
  );
}

/** What the person can still do to the card's changes. */
type Settled = "approved" | "revising" | undefined;

function Keep({
  change,
  settled,
  line,
}: {
  readonly change: Change;
  readonly settled: Settled;
  readonly line: string;
}) {
  const { t } = useTranslation();
  const live = useCvKeep();
  const [own, setOwn] = useState(change.kept);
  if (settled !== undefined) {
    return <span className="text-ink-muted">{change.kept ? t("cv.kept") : t("cv.dropped")}</span>;
  }
  const { index } = change;
  const [kept, setKept] =
    live === undefined || index === undefined
      ? [own, setOwn]
      : [change.kept, (keep: boolean) => live.keep(index, keep)];
  return (
    <Switch.Root
      checked={kept}
      onCheckedChange={setKept}
      disabled={live?.saving === true}
      aria-label={t("cv.keep")}
      aria-describedby={line}
      className={`relative h-5 w-9 shrink-0 rounded-full border border-line-strong bg-sunken data-checked:border-action data-checked:bg-action ${FOCUS}`}
    >
      <Switch.Thumb className="ms-px block size-4 rounded-full bg-line-strong data-checked:bg-on-action transition-[margin] data-checked:ms-4 motion-reduce:transition-none" />
    </Switch.Root>
  );
}

function Line({ line, settled, sheet }: Shown & { readonly settled: Settled }) {
  const { t } = useTranslation();
  const language = useLanguage();
  const id = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const live = useCvKeep();
  if (line.change === undefined) {
    return (
      <li dir={lineDirection(line.text, sheet)} className={OWN}>
        {line.text}
      </li>
    );
  }
  // On the live card the person's switch keeps or drops the change, and its marks follow.
  const { index } = line.change;
  const change =
    live === undefined || index === undefined || settled === "approved"
      ? line.change
      : { ...line.change, kept: live.kept(index) };
  const comment =
    !live?.takesComments || index === undefined || settled !== undefined
      ? undefined
      : { live, index, opener };
  return (
    <li className="-ms-3 border-s-2 border-link ps-2.5">
      <span id={id}>
        <Marked line={line} change={change} sheet={sheet} />
      </span>
      <span className="mt-1 flex items-start justify-between gap-3">
        {/* The note is the app's own words, so it reads in the app's language over any CV. */}
        <span data-note="" lang={language} dir={directionOf(language)} className="text-ink-muted">
          {t("cv.from", { entry: change.source })}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {comment === undefined ? null : <CommentButton {...comment} line={id} />}
          <Keep change={change} settled={settled} line={id} />
        </span>
      </span>
      {comment === undefined ? null : <LineComment {...comment} />}
    </li>
  );
}

function failureWords(failure: CvKeep["failure"], t: TFunction) {
  if (failure === "changed") return t("cv.changed");
  return failure === "send" ? t("cv.sendFailed") : t("cv.saveFailed");
}

/** Says that the comments sent have no answer yet, and which button of the feed sends them again. */
function Unanswered({ press }: { readonly press: NonNullable<CvItem["unanswered"]> }) {
  const { t } = useTranslation();
  const words = {
    tryAgain: t("cv.unansweredTryAgain"),
    goOn: t("cv.unansweredGoOn"),
    later: t("cv.unansweredYet"),
  };
  return <p className="text-small text-ink-muted">{words[press]}</p>;
}

function CvApproval({ item, unchanged }: { readonly item: CvItem; readonly unchanged: boolean }) {
  const { t } = useTranslation();
  const live = useCvKeep();
  if (live?.reload) {
    return (
      <>
        <p role="alert" className="text-small text-danger">
          {t("cv.reloadFailed")}
        </p>
        <Button kind="main" icon={RotateCw} className="self-start" onClick={live.reload}>
          {t("cv.reload")}
        </Button>
      </>
    );
  }
  return (
    <>
      {item.unanswered === undefined ? null : <Unanswered press={item.unanswered} />}
      {live === undefined || item.original === undefined ? null : (
        <CvFile original={item.original} unchanged={unchanged} live={live} />
      )}
      {item.saveFailed || live?.failure ? (
        <p role="alert" className="text-small text-danger">
          {failureWords(live?.failure ?? null, t)}
        </p>
      ) : null}
      {/* Once the person wrote a comment, sending it is the step's one main action. */}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          kind={live?.commented ? "quiet" : "main"}
          icon={FileCheck}
          onClick={live?.approve}
          disabled={live?.saving === true}
        >
          {t("workspace.approveCv")}
        </Button>
        {live?.commented ? (
          <Button kind="main" icon={Send} pointing onClick={live.send} disabled={live.saving}>
            {t("cv.sendComments")}
          </Button>
        ) : null}
      </div>
    </>
  );
}

/** Whether the agent proposed no change to the CV. */
const asItIs = ({ sections }: CvItem) =>
  sections.every(({ lines }) => lines.every((line) => line.change === undefined));

/** Whether a change of `item` is off, by the person's switch on the live card. */
const someOff = ({ sections }: CvItem, live: CvKeep | undefined) =>
  sections.some(({ lines }) =>
    lines.some(({ change }) => {
      if (change === undefined) return false;
      return !(change.index === undefined
        ? change.kept
        : (live?.kept(change.index) ?? change.kept));
    }),
  );

interface PaperProps {
  readonly item: CvItem;
  readonly settled: "approved" | "revising" | undefined;
}

/** The CV as a printed page, with its changes in the margin. */
function Paper({ item, settled }: PaperProps) {
  const sheet = directionOf(item.language);
  return (
    <div
      lang={item.language}
      dir={sheet}
      className="rounded-sheet bg-paper px-6 py-5 text-small shadow-sheet"
    >
      <p dir={lineDirection(item.name, sheet)} className={`text-heading font-medium ${OWN}`}>
        {item.name}
      </p>
      <p dir={lineDirection(item.headline, sheet)} className={`text-ink-muted ${OWN}`}>
        {item.headline}
      </p>
      {item.sections.map((section) => (
        <section key={section.heading} className="mt-4">
          <h3 className="border-b border-line pb-1 font-medium">
            <Heading text={section.heading} sheet={sheet} />
          </h3>
          <ul className="mt-2 flex flex-col gap-2">
            {section.lines.map((line) => (
              // A line moved is one removed and one added with the same words, so the change counts.
              <Line
                key={`${line.change?.index} ${line.text}`}
                line={line}
                settled={settled}
                sheet={sheet}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** The card's name with when its CV was approved. In a copy, the way to another CV stands here. */
function CardHeading({ item }: { readonly item: CvItem }) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h2
        data-card="cv"
        tabIndex={-1}
        className={`rounded-control text-heading font-medium ${FOCUS}`}
      >
        {t("cv.title")}
      </h2>
      {item.approvedAt === undefined ? null : (
        <p className="text-small text-ink-muted">
          {t("cv.approvedAt", { time: clock(item.approvedAt, locale) })}
        </p>
      )}
      {item.fork?.chooseAnother ? <ChooseAnother /> : null}
    </div>
  );
}

/**
 * The first moment: the tailored CV as a printed page, each change marked in the margin with
 * the profile entry it comes from, a switch to keep or drop it until the CV is approved, and the
 * person's comment on it, which asks the agent to propose its changes again.
 */
export function CvChanges({ item }: { readonly item: CvItem }) {
  const { t } = useTranslation();
  const approved = item.approvedAt !== undefined;
  const settled = approved ? "approved" : item.revising && "revising";
  const unchanged = asItIs(item);
  const live = useCvKeep();
  const { fork = {} } = item;
  return (
    <section className="flex flex-col gap-3">
      <CardHeading item={item} />
      {fork.brought === undefined ? null : <BroughtRow {...fork.brought} />}
      {unchanged && !approved ? (
        <p className="text-small text-ink-muted">{t("cv.unchanged")}</p>
      ) : null}
      <Paper item={item} settled={settled} />
      {settled === "revising" ? (
        <p role="status" className="text-small text-ink-muted">
          {t("cv.revising")}
        </p>
      ) : null}
      {item.file === undefined ? null : <ApprovedFile {...item.file} />}
      {settled === undefined ? <CvApproval item={item} unchanged={unchanged} /> : null}
      {fork.bringBack === undefined ? null : (
        // Once the CV is approved, only the changes kept go along.
        <BringBackRow {...fork.bringBack} someOff={!approved && someOff(item, live)} />
      )}
    </section>
  );
}
