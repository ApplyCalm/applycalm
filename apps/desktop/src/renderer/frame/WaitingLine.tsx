// The applications that wait for the agent, in the order they start. The rows, Start now, Move up
// and down and Remove follow T3 Code's queue (QueuedRunsControl.tsx).
import { ArrowUpToLine, ChevronDown, ChevronUp, Play, X } from "lucide-react";
import { type MouseEvent, type RefObject, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Button,
  CutText,
  IconButton,
  JobRow,
  measureEdges,
  useFade,
  type RowMenu,
  RowName,
} from "@applycalm/ui";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { useFrameData } from "./frame-data.ts";
import { type LineRow, lineRows } from "./line-rows.ts";
import { LineRests } from "./LineRests.tsx";
import { RoomHolders } from "./RoomHolders.tsx";
import { useLineJobs, useLineWords } from "./line-words.ts";

type Step = "up" | "down" | "start" | "remove";

/** The button the keyboard goes back to once the line is drawn in its new order. */
interface Pressed {
  readonly id: string;
  readonly step: Step;
}

const buttonOf = (list: HTMLElement | null, { id, step }: Pressed) =>
  list?.querySelector<HTMLElement>(`[data-line="${CSS.escape(id)}"] [data-step="${step}"]`);

/**
 * Moves, starts and removes entries, keeps the keyboard at the line and one that moves in sight, and
 * says its new place.
 */
function useSteps(rows: readonly LineRow[], list: RefObject<HTMLElement | null>) {
  const { t } = useTranslation();
  const locale = useLocale();
  const pressed = useRef<Pressed>(undefined);
  const [moved, setMoved] = useState<string>();
  const order = rows.map(({ id }) => id).join(" ");
  const drawn = useRef(order);
  // A row that moves or goes lets go of the keyboard. One the person took elsewhere stays there.
  useLayoutEffect(() => {
    if (drawn.current === order) return;
    drawn.current = order;
    const last = pressed.current;
    pressed.current = undefined;
    if (last === undefined) return;
    const button = buttonOf(list.current, last);
    if (document.activeElement === document.body) button?.focus();
    if (last.step !== "remove") button?.closest("li")?.scrollIntoView({ block: "nearest" });
  }, [order, list]);
  const move = (row: LineRow, step: "up" | "down") => {
    const to = row[step];
    if (to === undefined) return;
    pressed.current = { id: row.id, step };
    setMoved(row.id);
    void window.applycalm.moveInLine({ application: row.id, ...to });
  };
  const start = ({ id, starts }: LineRow) => {
    if (starts === undefined) return;
    // One that only goes first is a move, whose new place a screen reader hears.
    pressed.current = starts === "now" ? undefined : { id, step: "start" };
    setMoved(starts === "now" ? undefined : id);
    void window.applycalm.startWaiting(id);
  };
  const remove = (row: LineRow, { detail }: MouseEvent) => {
    // The next row comes under the pointer, so the second press of a double press is left out.
    if (detail > 1) return;
    const at = rows.indexOf(row);
    const next = rows[at + 1] ?? rows[at - 1];
    pressed.current = next && { id: next.id, step: "remove" };
    setMoved(undefined);
    void window.applycalm.leaveLine(row.id);
  };
  const place = rows.findIndex(({ id }) => id === moved);
  const said =
    place === -1
      ? ""
      : t("line.place", {
          role: rows[place]?.role,
          place: count(place + 1, locale),
          total: count(rows.length, locale),
        });
  return { move, start, remove, said };
}

// The list cuts what a ring draws past its edges, so the ring is drawn inside the button.
const RING = "focus-visible:-outline-offset-2!";
const OFF = `${RING} aria-disabled:text-line-strong aria-disabled:hover:bg-transparent`;
// A finger has no hover, so there the buttons always show, in a line of their own.
const SHOWN_ON_HOVER =
  "pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100";
const HIDDEN_ON_HOVER =
  "pointer-fine:group-focus-within:opacity-0 pointer-fine:group-hover:opacity-0 pointer-coarse:mb-6";

interface RowProps {
  readonly row: LineRow;
  readonly open: boolean;
  readonly steps: ReturnType<typeof useSteps>;
  readonly menu: RowMenu;
  readonly onPick: (() => void) | undefined;
}

function RowButtons({ row, steps }: Pick<RowProps, "row" | "steps">) {
  const { t } = useTranslation();
  const words = useLineWords();
  const { role, id, starts } = row;
  const moves = starts === "next" || starts === "front";
  return (
    <span data-line={id} className={`absolute end-2 bottom-1 flex gap-1 ${SHOWN_ON_HOVER}`}>
      <IconButton
        icon={ChevronUp}
        size="small"
        name={t("line.moveUp", { role })}
        data-step="up"
        aria-disabled={row.up === undefined}
        className={OFF}
        onClick={() => steps.move(row, "up")}
      />
      <IconButton
        icon={ChevronDown}
        size="small"
        name={t("line.moveDown", { role })}
        data-step="down"
        aria-disabled={row.down === undefined}
        className={OFF}
        onClick={() => steps.move(row, "down")}
      />
      <IconButton
        icon={moves ? ArrowUpToLine : Play}
        size="small"
        name={words.startNames(row).ofRow}
        title={words.startHint(row)}
        data-step="start"
        aria-disabled={starts === undefined}
        className={OFF}
        onClick={() => steps.start(row)}
      />
      <IconButton
        icon={X}
        size="small"
        name={t("line.removeRole", { role })}
        data-step="remove"
        className={RING}
        onClick={(event) => steps.remove(row, event)}
      />
    </span>
  );
}

/** A row of the sidebar as Working on draws it, with the same menu, and the line's buttons. */
function Row({ row, open, steps, menu, onPick }: RowProps) {
  const { t } = useTranslation();
  const { base } = useFrameData();
  const { reason } = useLineWords();
  const { id, role } = row;
  return (
    <JobRow
      row={{ id, href: `${base}workspace/${id}`, menuName: t("commands.jobMenu", { role }) }}
      menu={menu}
      onPick={onPick}
      compact={false}
      aria-current={open ? "page" : undefined}
      controls={<RowButtons row={row} steps={steps} />}
    >
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-small">
        <span className="flex pe-6">
          <RowName id={id} name={role} className="font-medium text-ink" />
        </span>
        <CutText
          data-reason=""
          text={reason(row)}
          className={`text-ink-muted ${HIDDEN_ON_HOVER}`}
        />
      </span>
    </JobRow>
  );
}

/** Says why entries that wait for the person's Continue do not start, with the way on. */
function AfterRestart() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-start gap-2 px-2 pb-2 text-small text-ink-muted">
      <p>{t("line.afterRestart")}</p>
      <Button size="small" icon={Play} onClick={() => void window.applycalm.goOnWithLine()}>
        {t("line.goOn")}
      </Button>
    </div>
  );
}

/** Says what makes room for one that has none, while every tab holds a page for the person. */
function NoRoom({ onPick }: Pick<WaitingLineProps, "onPick">) {
  const { noRoom } = useLineWords();
  return (
    <div className="flex flex-col gap-1 px-2 py-2">
      <p className="text-small text-pretty text-ink-muted">{noRoom}</p>
      <RoomHolders onPick={onPick} />
    </div>
  );
}

interface WaitingLineProps {
  /** The application open in the Workspace or beside the Applications list. */
  readonly openId: string | undefined;
  /** The application whose Workspace is open, where the strip over its message box says the same. */
  readonly strip: string | undefined;
  readonly menu: RowMenu;
  readonly onPick: (() => void) | undefined;
}

function Line({
  rows,
  openId,
  strip,
  ...picks
}: WaitingLineProps & { readonly rows: readonly LineRow[] }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const list = useFade();
  const steps = useSteps(rows, list);
  const full = rows.filter(({ room }) => !room);
  // Its button is the one way on, so it stays in sight.
  const stopped = rows.some(({ why }) => why === "restart");
  return (
    <section
      data-part="waiting-line"
      aria-label={t("line.title")}
      className={`flex max-h-2/5 shrink-99 flex-col px-2 py-1 ${stopped ? "min-h-44" : "min-h-24"}`}
    >
      <p className="flex h-8 shrink-0 items-center gap-2 px-2 text-small font-medium text-ink-muted">
        <span>{t("line.title")}</span>
        <span className="font-normal tabular-nums">{count(rows.length, locale)}</span>
      </p>
      <div
        ref={list}
        onScroll={(event) => measureEdges(event.currentTarget)}
        className="working-list min-h-0 overflow-y-auto [scrollbar-width:none]"
      >
        {/* Over the rows, since a long line would hide it below them. */}
        {stopped ? <AfterRestart /> : null}
        <LineRests className="px-2 pb-2" except={strip} />
        <ol className="flex flex-col divide-y divide-line">
          {rows.map((row) => (
            <Row key={row.id} row={row} open={row.id === openId} steps={steps} {...picks} />
          ))}
        </ol>
        {/* Under the rows, so what waits stays in sight, and it scrolls with them where it has no room. */}
        {full.length > 0 && !full.some(({ id }) => id === strip) ? (
          <NoRoom onPick={picks.onPick} />
        ) : null}
      </div>
      <span role="status" className="sr-only">
        {steps.said}
      </span>
    </section>
  );
}

/** The waiting line in the sidebar, once an application waits. A preview page has none. */
export function WaitingLine(props: WaitingLineProps) {
  const { line } = useFrameData();
  const known = useLineJobs();
  if (line === undefined || line.entries.length === 0) return null;
  return <Line rows={lineRows(line, known)} {...props} />;
}
