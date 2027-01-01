import { ChevronDown, ChevronRight } from "lucide-react";
import { useId } from "react";
import { FOCUS } from "../Button.tsx";
import { Icon } from "../Icon.tsx";
import { measureEdges, useFade } from "./fade.ts";
import { JobRow, type RowMenu } from "./JobRow.tsx";
import { QuietJob, type QuietRow } from "./QuietJob.tsx";

/** The applications the person is done with for now, folded under Working on. */
export interface Settled {
  readonly title: string;
  readonly count: string;
  readonly rows: readonly QuietRow[];
  readonly open: boolean;
  readonly onOpen: (open: boolean) => void;
}

interface SettledGroupProps {
  readonly settled: Settled;
  readonly menu: RowMenu | undefined;
  /** The application open in the Workspace or beside the Applications list. */
  readonly openId: string | undefined;
  readonly onPick: (() => void) | undefined;
}

/** T3 Code's Settled section: its heading folds its rows, which scroll apart from Working on's. */
export function SettledGroup({ settled, menu, openId, onPick }: SettledGroupProps) {
  const list = useId();
  const faded = useFade<HTMLUListElement>();
  const { title, count, rows, open, onOpen } = settled;
  if (rows.length === 0) return null;
  return (
    <section
      data-part="settled"
      aria-label={title}
      className={`flex max-h-1/2 shrink-9999 flex-col px-2 py-1 ${open && rows.length > 1 ? "min-h-24" : ""}`}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={list}
        onClick={() => onOpen(!open)}
        className={`flex h-8 shrink-0 items-center gap-2 rounded-control px-2 text-small font-medium text-ink-muted hover:bg-lit ${FOCUS}`}
      >
        <span>{title}</span>
        <span className="flex-1 text-start font-normal tabular-nums">{count}</span>
        <Icon icon={open ? ChevronDown : ChevronRight} pointing={!open} />
      </button>
      <ul
        id={list}
        ref={faded}
        hidden={!open}
        onScroll={(event) => measureEdges(event.currentTarget)}
        className="working-list flex min-h-0 flex-col divide-y divide-line overflow-y-auto [scrollbar-width:none] [&[hidden]]:hidden"
      >
        {rows.map((row) => (
          <JobRow
            key={row.id}
            row={row}
            menu={menu}
            onPick={onPick}
            compact={!row.company}
            aria-current={row.id === openId ? "page" : undefined}
          >
            <QuietJob row={row} />
          </JobRow>
        ))}
      </ul>
    </section>
  );
}
