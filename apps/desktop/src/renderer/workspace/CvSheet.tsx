// The tailored CV as a printed page, each change on its line, for the CV card and for two versions
// side by side.
import { Switch } from "@base-ui/react/switch";
import { Fragment, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { lineDirection } from "@applycalm/resume-engine/line-direction";
import { FOCUS } from "@applycalm/ui";
import { type Direction, directionOf } from "../../shared/settings.ts";
import { useLanguage } from "../i18n.ts";
import type { CvLine, FeedItem } from "../preview/model.ts";
import { CommentButton, LineComment, SentComment } from "./CvComment.tsx";
import { cvWaits, useCvKeep } from "./cv-keep.ts";

type CvItem = Omit<Extract<FeedItem, { kind: "cv" }>, "at" | "kind">;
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

/** What the person can still do to the changes. Two versions side by side show them alone. */
type Settled = "approved" | "revising" | "compared" | undefined;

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
  // A page to compare says only what its version leaves out.
  if (settled === "compared" && change.kept) return null;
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
      disabled={cvWaits(live)}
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
      {change.sent === undefined ? null : <SentComment text={change.sent} />}
      {comment === undefined ? null : <LineComment {...comment} />}
    </li>
  );
}

interface SheetProps {
  readonly item: CvItem;
  readonly settled: Settled;
  /** The row of each section, counted from 1, in a grid it shares with the page beside it. */
  readonly rows?: readonly number[];
}

/** The CV as a printed page. A line moved is one removed and one added with the same words. */
export function CvSheet({ item, settled, rows }: SheetProps) {
  const sheet = directionOf(item.language);
  return (
    <div
      lang={item.language}
      dir={sheet}
      style={rows === undefined ? undefined : { gridRow: "2 / -1" }}
      className={`rounded-sheet bg-paper py-5 text-small shadow-sheet ${rows === undefined ? "px-6" : "m-3 grid grid-rows-subgrid px-5"}`}
    >
      {item.name === undefined ? null : (
        <div>
          <p dir={lineDirection(item.name, sheet)} className={`text-heading font-medium ${OWN}`}>
            {item.name}
          </p>
          {item.headline === undefined ? null : (
            <p dir={lineDirection(item.headline, sheet)} className={`text-ink-muted ${OWN}`}>
              {item.headline}
            </p>
          )}
        </div>
      )}
      {item.sections.map((section, at) => (
        <section
          key={`${at} ${section.heading}`}
          style={rows === undefined ? undefined : { gridRow: 1 + (rows[at] ?? 0) }}
          className="mt-4 min-w-0 first:mt-0"
        >
          <h3 className="border-b border-line pb-1 font-medium">
            <Heading text={section.heading} sheet={sheet} />
          </h3>
          <ul className="mt-2 flex flex-col gap-2">
            {section.lines.map((line, nth) => (
              // A line moved is one removed and one added with the same words, so the change counts.
              // Lines of no change may read the same, and their place keeps them apart.
              <Line
                key={`${line.change?.index ?? `at ${nth}`} ${line.text}`}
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
