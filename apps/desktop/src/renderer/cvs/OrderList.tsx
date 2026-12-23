// A list the person puts in order, by dragging a row or with its Move up and Move down.
import { ArrowDown, ArrowUp, GripVertical, X } from "lucide-react";
import { type DragEvent, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon, IconButton } from "@applycalm/ui";
import { count, isolated } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { moved, passes } from "./order.ts";

export interface OrderRow {
  readonly id: string;
  readonly name: string;
  /** A quiet line under the name, such as the company of an entry. */
  readonly note?: string;
}

interface OrderListProps {
  readonly label: string;
  readonly rows: readonly OrderRow[];
  /** Takes the ids in their new order. */
  readonly onOrder: (ids: string[]) => void;
  /** Takes a row out of the list. A list with none keeps every row. */
  readonly onRemove?: (id: string) => void;
}

// A drop anywhere in the window keeps the order shown. Escape puts the first one back.
const allowDrop = (event: globalThis.DragEvent) => event.preventDefault();

/** The drag of a row by its grip. The rows change places while it runs. */
function useRowDrag(ids: readonly string[], onOrder: (ids: string[]) => void) {
  const [dragged, setDragged] = useState<string | undefined>(undefined);
  const before = useRef<readonly string[]>(ids);
  // A list that goes during a drag, as with its screen, hears no end of it.
  useEffect(() => () => document.removeEventListener("dragover", allowDrop), []);
  return {
    dragged,
    start: (event: DragEvent<HTMLElement>, id: string) => {
      const row = event.currentTarget.closest("li");
      if (row !== null) {
        // The row stays where the pointer took it, whichever side its grip is on.
        const { left, top } = row.getBoundingClientRect();
        event.dataTransfer.setDragImage(row, event.clientX - left, event.clientY - top);
      }
      event.dataTransfer.effectAllowed = "move";
      before.current = ids;
      document.addEventListener("dragover", allowDrop);
      setDragged(id);
    },
    over: (event: DragEvent<HTMLElement>, to: number) => {
      if (dragged === undefined) return;
      const from = ids.indexOf(dragged);
      if (passes(from, to, event.clientY, event.currentTarget.getBoundingClientRect()))
        onOrder(moved(ids, from, to));
    },
    end: (event: DragEvent<HTMLElement>) => {
      document.removeEventListener("dragover", allowDrop);
      setDragged(undefined);
      if (event.dataTransfer.dropEffect === "none") onOrder([...before.current]);
    },
  };
}

interface MoveProps {
  readonly name: string;
  readonly first: boolean;
  readonly last: boolean;
  readonly by: (step: 1 | -1) => void;
}

const OFF = "aria-disabled:text-line-strong aria-disabled:hover:bg-transparent";

/** Move up and Move down. One at its end stays in the tab order, so the focus is not lost there. */
function Moves({ name, first, last, by }: MoveProps) {
  const { t } = useTranslation();
  return (
    <>
      <IconButton
        icon={ArrowUp}
        name={t("order.up", { name })}
        aria-disabled={first}
        className={OFF}
        onClick={() => {
          if (!first) by(-1);
        }}
      />
      <IconButton
        icon={ArrowDown}
        name={t("order.down", { name })}
        aria-disabled={last}
        className={OFF}
        onClick={() => {
          if (!last) by(1);
        }}
      />
    </>
  );
}

function RowName({ row }: { readonly row: OrderRow }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col">
      <span data-row-name="" className="text-body">
        <bdi>{row.name}</bdi>
      </span>
      {row.note === undefined ? null : (
        <span className="text-small text-ink-muted">
          <bdi>{row.note}</bdi>
        </span>
      )}
    </span>
  );
}

interface RowProps {
  readonly row: OrderRow;
  /** Its place, from 0, of `all` rows. */
  readonly at: number;
  readonly all: number;
  readonly drag: ReturnType<typeof useRowDrag>;
  readonly by: (step: 1 | -1) => void;
  readonly remove: (() => void) | undefined;
}

function Row({ row, at, all, drag, by, remove }: RowProps) {
  const { t } = useTranslation();
  const name = isolated(row.name);
  return (
    <li
      onDragOver={(event) => drag.over(event, at)}
      className={`flex items-center gap-1 py-1 ps-1 pe-2 ${drag.dragged === row.id ? "bg-sunken" : ""}`}
    >
      <span
        data-grip=""
        aria-hidden="true"
        draggable
        onDragStart={(event) => drag.start(event, row.id)}
        onDragEnd={drag.end}
        className="grid size-8 shrink-0 cursor-grab place-items-center text-ink-muted"
      >
        <Icon icon={GripVertical} />
      </span>
      <RowName row={row} />
      <Moves name={name} first={at === 0} last={at === all - 1} by={by} />
      {remove === undefined ? null : (
        <IconButton icon={X} name={t("order.remove", { name })} onClick={remove} />
      )}
    </li>
  );
}

/** The rows in their order. A screen reader hears where a moved row now stands. */
export function OrderList({ label, rows, onOrder, onRemove }: OrderListProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const list = useRef<HTMLOListElement>(null);
  const [said, setSaid] = useState("");
  const ids = rows.map((row) => row.id);
  const drag = useRowDrag(ids, onOrder);
  const step = (row: OrderRow, at: number, by: 1 | -1) => {
    onOrder(moved(ids, at, at + by));
    const [place, all] = [count(at + by + 1, locale), count(ids.length, locale)];
    setSaid(t("order.moved", { name: isolated(row.name), place, all }));
  };
  const removing = (id: string) =>
    onRemove === undefined
      ? undefined
      : () => {
          onRemove(id);
          // The pressed button goes with its row, so the list takes the focus it held.
          list.current?.focus();
        };
  // Holds the hidden line below in place, which would otherwise make the window scroll.
  return (
    <div className="relative">
      <ol
        ref={list}
        tabIndex={-1}
        aria-label={label}
        className="flex flex-col divide-y divide-line overflow-hidden rounded-card border border-line bg-raised outline-none"
      >
        {rows.map((row, at) => (
          <Row
            key={row.id}
            row={row}
            at={at}
            all={rows.length}
            drag={drag}
            by={(by) => step(row, at, by)}
            remove={removing(row.id)}
          />
        ))}
      </ol>
      <p role="status" className="sr-only">
        {said}
      </p>
    </div>
  );
}
