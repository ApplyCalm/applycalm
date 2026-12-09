import { type LucideIcon, SquarePen } from "lucide-react";
import { type DOMAttributes, type DragEvent, type ReactNode, useId } from "react";
import { FOCUS, IconButton } from "../Button.tsx";
import { CutText } from "../CutText.tsx";
import { Icon } from "../Icon.tsx";

/** One destination of the navigation, with its name in the person's language. */
export interface NavigationItem {
  readonly id: string;
  readonly icon: LucideIcon;
  readonly href: string;
  readonly name: string;
}

/** One application in progress, as the sidebar lists it under Working on. */
interface WorkingRow {
  readonly id: string;
  readonly href: string;
  readonly role: string;
  /** When it last changed, already written in the person's language. */
  readonly when: string;
  readonly company: string;
  /** The mark of what it waits for. */
  readonly step: ReactNode;
}

/** What a row does as files are dragged over it, as T3 Code's thread rows take a drop of files. */
interface RowDrop {
  /** The row the files are held over. */
  readonly over: string | undefined;
  readonly on: (
    id: string,
  ) => Pick<
    DOMAttributes<HTMLAnchorElement>,
    "onDragEnter" | "onDragOver" | "onDragLeave" | "onDrop"
  >;
}

interface SidebarProps {
  readonly product: string;
  readonly navigation: {
    readonly name: string;
    readonly items: readonly NavigationItem[];
    readonly current: string;
  };
  readonly workingOn: {
    readonly title: string;
    readonly count: string;
    /** Said in place of the rows when nothing is in progress. */
    readonly empty: string;
    readonly rows: readonly WorkingRow[];
    /** The application open in the Workspace. */
    readonly openId: string | undefined;
    readonly drop?: RowDrop | undefined;
  };
  /** The button that starts a new application, as T3 Code's New thread. */
  readonly newApplication: {
    readonly name: string;
    /** Shown on hover: the name and its shortcut. */
    readonly hint: string;
    readonly onOpen: () => void;
  };
  /** The person's menu, at the foot of the sidebar. */
  readonly person: ReactNode;
  /** Called when the person picks an item, so the sidebar shown over the panes can hide. */
  readonly onPick?: (() => void) | undefined;
}

const ITEM = `flex items-center gap-2 rounded-control px-2 ${FOCUS}`;
// A row's hairline is its bottom border: clear it on the open row and on the row above it.
const NO_LINE_BY_OPEN_ROW =
  "[&:has(>[aria-current=page])]:border-transparent [&:has(+li>[aria-current=page])]:border-transparent";

function Destinations({ navigation, onPick }: Pick<SidebarProps, "navigation" | "onPick">) {
  return (
    <nav aria-label={navigation.name} className="px-2">
      <ul className="flex flex-col gap-0.5">
        {navigation.items.map((item) => (
          <li key={item.id}>
            <a
              href={item.href}
              onClick={onPick}
              aria-current={item.id === navigation.current ? "page" : undefined}
              className={`${ITEM} h-8 text-body text-ink hover:bg-line aria-[current=page]:bg-accent-soft aria-[current=page]:text-accent-ink`}
            >
              <Icon icon={item.icon} />
              {item.name}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Row({ row }: { readonly row: WorkingRow }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-small">
      <span className="flex items-baseline gap-2">
        <CutText data-role="" text={row.role} className="min-w-0 flex-1 font-medium text-ink" />
        <span className="shrink-0 text-meta text-ink-muted tabular-nums">{row.when}</span>
      </span>
      <span className="flex items-center gap-2">
        <CutText text={row.company} className="min-w-0 flex-1 text-ink-muted" />
        {row.step}
      </span>
    </span>
  );
}

/** A row's drag handlers, whose drop closes the list over the page as a click on the row does. */
function rowDrop(drop: RowDrop | undefined, id: string, onPick: (() => void) | undefined) {
  if (drop === undefined) return {};
  const handlers = drop.on(id);
  return {
    ...handlers,
    onDrop: (event: DragEvent<HTMLAnchorElement>) => {
      handlers.onDrop?.(event);
      onPick?.();
    },
  };
}

type WorkingOnProps = Pick<SidebarProps, "workingOn" | "newApplication" | "onPick">;

function WorkingOn({ workingOn, newApplication, onPick }: WorkingOnProps) {
  const labelId = useId();
  return (
    <nav aria-labelledby={labelId} className="mt-5 flex min-h-0 flex-1 flex-col px-2">
      {/* The button stands beside the heading, so the list's name is the heading's words alone. */}
      <div className="flex h-8 items-center gap-2 ps-2">
        <p id={labelId} className="flex min-w-0 flex-1 gap-2 text-small font-medium text-ink-muted">
          <span>{workingOn.title}</span>
          {workingOn.rows.length === 0 ? null : (
            <span className="font-normal tabular-nums">{workingOn.count}</span>
          )}
        </p>
        <IconButton
          icon={SquarePen}
          name={newApplication.name}
          title={newApplication.hint}
          onClick={() => {
            newApplication.onOpen();
            onPick?.();
          }}
        />
      </div>
      {workingOn.rows.length === 0 ? (
        <p className="px-2 py-1 text-small text-ink-muted">{workingOn.empty}</p>
      ) : null}
      {/* No scrollbar, as T3 Code's sidebar has none, so the rows keep the heading's width. */}
      <ul className="flex min-h-0 flex-col divide-y divide-line overflow-y-auto [scrollbar-width:none]">
        {workingOn.rows.map((row) => (
          // The open row's ring is its edge, so no hairline runs above or under it.
          <li key={row.id} className={`py-0.5 ${NO_LINE_BY_OPEN_ROW}`}>
            <a
              href={row.href}
              onClick={onPick}
              aria-current={row.id === workingOn.openId ? "page" : undefined}
              data-over={workingOn.drop?.over === row.id ? "" : undefined}
              {...rowDrop(workingOn.drop, row.id, onPick)}
              className={`${ITEM} h-13 hover:bg-line aria-[current=page]:bg-surface aria-[current=page]:ring-1 aria-[current=page]:ring-line data-over:bg-line data-over:ring-1 data-over:ring-accent`}
            >
              <Row row={row} />
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The frame's sidebar: the product's name, the destinations, Working on, the person's menu. */
export function Sidebar(props: SidebarProps) {
  const { product, navigation, workingOn, newApplication, person, onPick } = props;
  return (
    <div
      data-part="sidebar"
      className="flex h-full w-sidebar flex-col border-e border-line bg-sunken text-ink"
    >
      <div data-part="brand" className="flex h-12 shrink-0 items-center gap-2 px-4">
        <span aria-hidden="true" className="brand-mark size-5 shrink-0" />
        <span className="text-heading font-medium">{product}</span>
      </div>
      <Destinations navigation={navigation} onPick={onPick} />
      <WorkingOn workingOn={workingOn} newApplication={newApplication} onPick={onPick} />
      <div className="border-t border-line p-2">{person}</div>
    </div>
  );
}
