// Over the message box of an application that waits its turn: what it waits for, as T3 Code's queue
// stands over its composer, with the ways to start it now and to take it out.
import { ArrowUpToLine, Clock, Play } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button, Icon } from "@applycalm/ui";
import { AccountLink } from "../frame/AccountLink.tsx";
import { useFrameData } from "../frame/frame-data.ts";
import { type LineRow, lineRows } from "../frame/line-rows.ts";
import { useLineJobs, useLineWords } from "../frame/line-words.ts";
import { RoomHolders } from "../frame/RoomHolders.tsx";
import { statusMark } from "./words.ts";

const YOURS = statusMark("needsYou");

/** The one reason it waits, and below it its place. */
function Reason({ row }: { readonly row: LineRow }) {
  const { t } = useTranslation();
  const words = useLineWords();
  const reason = words.longer(row) ?? words.reason(row);
  const starts = row.rests === undefined ? reason : words.rest(row.rests);
  const pressed = row.starts === "now" ? t("line.startsWhenPressed") : t("line.nextWhenPressed");
  const waits = row.why === "restart" ? pressed : starts;
  // A sentence takes the width, and the buttons then stand below it.
  const rests = row.room && row.rests !== undefined;
  const alone = row.room && row.starts === undefined;
  const long = !row.room || row.why === "restart" || rests || words.longer(row) !== undefined;
  const width = rests || (long && !alone) ? "basis-full" : alone ? "basis-36" : "basis-52";
  const place = rests ? words.place(row.id) : undefined;
  // Only the person can end this wait, so it has the mark of what needs them.
  const signedOut = row.room && row.rests !== undefined && "signedOut" in row.rests;
  return (
    <div className={`flex flex-1 items-start gap-2 ${width}`}>
      {/* Words of two lines leave the icon level with the first. */}
      <span className="flex h-8 shrink-0 items-center">
        {signedOut ? <Icon icon={YOURS.icon} className={YOURS.tone} /> : <Icon icon={Clock} />}
      </span>
      <div className="min-w-0 flex-1 py-1.5 pe-2 leading-5 text-pretty">
        <p role="status" className="text-ink">
          {row.room ? waits : words.noRoom}
        </p>
        {row.room ? null : <RoomHolders className="mt-2" scrolls />}
        {place === undefined ? null : <p>{place}</p>}
        {row.room && row.rests !== undefined && "signedOut" in row.rests ? (
          <div className="mt-2">
            <AccountLink agent={row.rests.agent} />
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function WaitingNotice({ application }: { readonly application: string }) {
  const { t } = useTranslation();
  const words = useLineWords();
  const { line } = useFrameData();
  const known = useLineJobs();
  const row = line && lineRows(line, known).find(({ id }) => id === application);
  if (row === undefined) return null;
  return (
    <div
      data-part="waits-in-line"
      className="mx-4 mb-2 flex flex-wrap items-start gap-x-2 rounded-control border border-dashed border-line-strong py-1 ps-3 pe-1 text-small text-ink-muted"
    >
      <Reason row={row} />
      <div className="ms-auto flex flex-wrap justify-end">
        {/* The first in the line starts by itself, so nothing is offered for it. */}
        {row.room && row.starts === undefined ? null : (
          <Button
            size="small"
            kind="plain"
            icon={row.starts === "now" || row.starts === undefined ? Play : ArrowUpToLine}
            disabled={!row.room}
            className="disabled:text-line-strong disabled:hover:bg-transparent"
            onClick={() => void window.applycalm.startWaiting(application)}
          >
            {words.startNames(row).name}
          </Button>
        )}
        <Button
          size="small"
          kind="plain"
          onClick={() => void window.applycalm.leaveLine(application)}
        >
          {t("line.remove")}
        </Button>
      </div>
    </div>
  );
}
