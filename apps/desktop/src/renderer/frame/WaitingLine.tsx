// The applications that wait for the agent, in the order they start. The rows, Start now, Move up
// and down and Remove follow T3 Code's queue (QueuedRunsControl.tsx).
import { ChevronDown, ChevronUp, Play, X } from "lucide-react";
import { type MouseEvent, type RefObject, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, CutText, FOCUS, IconButton, measureEdges } from "@applycalm/ui";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { useFrameData } from "./frame-data.ts";
import { type LineRow, lineRows } from "./line-rows.ts";
import { useLineJobs, useLineWords } from "./line-words.ts";
import { useFade } from "./use-fade.ts";

type Step = "up" | "down" | "remove";

/** The button the keyboard goes back to once the line is drawn in its new order. */
interface Pressed {
  readonly id: string;
  readonly step: Step;
}

const buttonOf = (list: HTMLElement | null, { id, step }: Pressed) =>
  list?.querySelector<HTMLElement>(`[data-line="${CSS.escape(id)}"] [data-step="${step}"]`);

/** Moves and removes entries, keeps the keyboard at the line and says the new place. */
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
    if (last !== undefined && document.activeElement === document.body)
      buttonOf(list.current, last)?.focus();
  }, [order, list]);
  const move = (row: LineRow, step: "up" | "down") => {
    const to = row[step];
    if (to === undefined) return;
    pressed.current = { id: row.id, step };
    setMoved(row.id);
    void window.applycalm.moveInLine({ application: row.id, ...to });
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
  return { move, remove, said };
}

const OFF = "aria-disabled:text-line-strong aria-disabled:hover:bg-transparent";
const SHOWN_ON_HOVER =
  "pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100";

interface RowProps {
  readonly row: LineRow;
  readonly open: boolean;
  readonly steps: ReturnType<typeof useSteps>;
  readonly onPick: (() => void) | undefined;
}

function RowButtons({ row, steps }: Pick<RowProps, "row" | "steps">) {
  const { t } = useTranslation();
  const words = useLineWords();
  const { role, room, id } = row;
  return (
    <span className={`absolute end-2 bottom-1 flex gap-1 ${SHOWN_ON_HOVER}`}>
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
        icon={Play}
        size="small"
        name={t("line.startRole", { role })}
        title={words.startHint(room)}
        aria-disabled={!room}
        className={OFF}
        onClick={() => {
          if (room) void window.applycalm.startWaiting(id);
        }}
      />
      <IconButton
        icon={X}
        size="small"
        name={t("line.removeRole", { role })}
        data-step="remove"
        onClick={(event) => steps.remove(row, event)}
      />
    </span>
  );
}

function Row({ row, open, steps, onPick }: RowProps) {
  const { base } = useFrameData();
  const { reason } = useLineWords();
  return (
    <li data-line={row.id} className="group relative py-0.5">
      <a
        href={`${base}workspace/${row.id}`}
        aria-current={open ? "page" : undefined}
        onClick={onPick}
        className={`flex min-h-11 flex-col justify-center gap-0.5 rounded-control px-2 text-small group-hover:bg-lit/60 aria-[current=page]:bg-lit ${FOCUS}`}
      >
        <CutText text={row.role} className="font-medium text-ink" />
        <CutText
          text={reason(row)}
          className="text-ink-muted group-focus-within:opacity-0 group-hover:opacity-0"
        />
      </a>
      <RowButtons row={row} steps={steps} />
    </li>
  );
}

/** Says why nothing of the line starts after a restart, with the way on. */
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

/** Says what makes room for the next one, while every tab holds a form that waits for the person. */
function NoRoom() {
  const { t } = useTranslation();
  return <p className="px-2 pb-2 text-small text-pretty text-ink-muted">{t("line.noRoom")}</p>;
}

interface WaitingLineProps {
  /** The application open in the Workspace or beside the Applications list. */
  readonly openId: string | undefined;
  readonly onPick: (() => void) | undefined;
}

function Line({ rows, openId, onPick }: WaitingLineProps & { readonly rows: readonly LineRow[] }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const list = useFade();
  const steps = useSteps(rows, list);
  return (
    <section
      data-part="waiting-line"
      aria-label={t("line.title")}
      className="flex max-h-1/3 min-h-19 flex-col px-2 py-1"
    >
      <p className="flex h-8 shrink-0 items-center gap-2 px-2 text-small font-medium text-ink-muted">
        <span>{t("line.title")}</span>
        <span className="font-normal tabular-nums">{count(rows.length, locale)}</span>
      </p>
      {rows.some(({ why }) => why === "restart") ? <AfterRestart /> : null}
      {rows.some(({ why }) => why === "forms") ? <NoRoom /> : null}
      <div
        ref={list}
        onScroll={(event) => measureEdges(event.currentTarget)}
        className="working-list min-h-0 overflow-y-auto [scrollbar-width:none]"
      >
        <ol className="flex flex-col divide-y divide-line">
          {rows.map((row) => (
            <Row key={row.id} row={row} open={row.id === openId} steps={steps} onPick={onPick} />
          ))}
        </ol>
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
