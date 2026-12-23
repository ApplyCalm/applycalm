import { Clock, Pin, SquarePen } from "lucide-react";
import { Icon } from "../Icon.tsx";
import {
  type DOMAttributes,
  type DragEvent,
  type ReactNode,
  useId,
  useLayoutEffect,
  useRef,
} from "react";
import { IconButton } from "../Button.tsx";
import { CutText } from "../CutText.tsx";
import { HideSidebarButton } from "./Frame.tsx";
import { JobRow, type RowMenu } from "./JobRow.tsx";
import { type Navigation, NavigationList } from "./NavigationList.tsx";
import { type Settled, SettledGroup } from "./SettledGroup.tsx";
import {
  SidebarSearchField,
  SearchResults,
  type SidebarSearch,
  searching,
} from "./SidebarSearch.tsx";

/** One application in progress, as the sidebar lists it under Working on. */
interface WorkingRow {
  readonly pinned: boolean;
  readonly snoozed: boolean;
  /** The word for a row that holds news the person has not seen, which its dot stands for. */
  readonly unread?: string;
  readonly id: string;
  readonly href: string;
  readonly role: string;
  /** When it last changed, already written in the person's language. */
  readonly when: string;
  readonly company: string;
  /** The mark of what it waits for. */
  readonly step: ReactNode;
  readonly menuName: string;
}

/** What a row does as files are dragged over it, as T3 Code's thread rows take a drop of files. */
interface RowDrop {
  /** The row the files are held over. */
  readonly over: string | undefined;
  readonly on: (
    id: string,
  ) => Pick<DOMAttributes<HTMLLIElement>, "onDragEnter" | "onDragOver" | "onDragLeave" | "onDrop">;
}

interface SidebarProps {
  readonly product: string;
  readonly navigation: Navigation;
  readonly workingOn: {
    readonly title: string;
    readonly count: string;
    /** Said in place of the rows when nothing is in progress. */
    readonly empty: string;
    readonly rows: readonly WorkingRow[];
    /** The application open in the Workspace or beside the Applications list. */
    readonly openId: string | undefined;
    readonly drop?: RowDrop | undefined;
    readonly menu?: RowMenu;
  };
  /** The applications settled, under Working on. A preview page has none. */
  readonly settled?: Settled | undefined;
  /** The button that starts a new application, as T3 Code's New thread. */
  readonly newApplication: {
    readonly name: string;
    /** Shown on hover: the name and its shortcut. */
    readonly hint: string;
    readonly onOpen: () => void;
  };
  /** The search over every application, at the top. A preview page draws none. */
  readonly search?: SidebarSearch | undefined;
  /** The person's menu, at the foot of the sidebar. */
  readonly person: ReactNode;
  /** Called when the person picks an item, so the sidebar shown over the panes can hide. */
  readonly onPick?: (() => void) | undefined;
}

function Row({ row }: { readonly row: WorkingRow }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-small">
      <span className="flex items-center gap-1">
        {row.unread === undefined ? null : (
          <span
            data-unread=""
            aria-hidden="true"
            title={row.unread}
            className="me-0.5 size-1.5 shrink-0 rounded-full bg-accent"
          />
        )}
        {row.pinned ? <Icon icon={Pin} className="text-ink-muted" /> : null}
        {row.snoozed ? <Icon icon={Clock} className="text-ink-muted" /> : null}
        <CutText data-role="" text={row.role} className="min-w-0 flex-1 font-medium text-ink" />
        {row.unread === undefined ? null : <span className="sr-only">{row.unread}</span>}
        <span className="min-w-5 shrink-0 text-end text-meta text-ink-muted tabular-nums group-hover:invisible group-focus-within:invisible">
          {row.when}
        </span>
      </span>
      {row.company || row.step ? (
        <span className="flex items-center gap-2">
          <CutText text={row.company} className="min-w-0 flex-1 text-ink-muted" />
          {row.step}
        </span>
      ) : null}
    </span>
  );
}

/** A row's drag handlers, whose drop closes the list over the page as a click on the row does. */
function rowDrop(drop: RowDrop | undefined, id: string, onPick: (() => void) | undefined) {
  if (drop === undefined) return {};
  const handlers = drop.on(id);
  return {
    ...handlers,
    onDrop: (event: DragEvent<HTMLLIElement>) => {
      handlers.onDrop?.(event);
      onPick?.();
    },
  };
}

type WorkingOnProps = Pick<SidebarProps, "workingOn" | "newApplication" | "onPick">;

/** Marks how far a list's rows run past each edge, which the style's fades follow. */
export function measureEdges(list: HTMLElement) {
  const room = list.scrollHeight - list.clientHeight;
  const above = Math.max(0, Math.min(list.scrollTop, room));
  list.toggleAttribute("data-scrollable", room > 0);
  list.style.setProperty("--above", `${above}px`);
  list.style.setProperty("--below", `${room - above}px`);
}

function useMeasuredList(rows: readonly WorkingRow[]) {
  const list = useRef<HTMLUListElement>(null);
  // A company or a next step can add a line without resizing the list.
  const extraLines = rows.filter((row) => Boolean(row.company || row.step)).length;
  useLayoutEffect(() => {
    const element = list.current;
    if (element === null) return undefined;
    measureEdges(element);
    if (rows.length + extraLines === 0) return undefined;
    const observer = new ResizeObserver(() => measureEdges(element));
    observer.observe(element);
    return () => observer.disconnect();
  }, [extraLines, rows.length]);
  return list;
}

function WorkingOn({ workingOn, newApplication, onPick }: WorkingOnProps) {
  const labelId = useId();
  const list = useMeasuredList(workingOn.rows);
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
      <ul
        ref={list}
        onScroll={(event) => measureEdges(event.currentTarget)}
        className="working-list flex min-h-0 flex-col divide-y divide-line overflow-y-auto [scrollbar-width:none]"
      >
        {workingOn.rows.map((row) => (
          <JobRow
            key={row.id}
            row={row}
            menu={workingOn.menu}
            onPick={onPick}
            compact={!row.company && !row.step}
            aria-current={row.id === workingOn.openId ? "page" : undefined}
            data-over={workingOn.drop?.over === row.id ? "" : undefined}
            drop={rowDrop(workingOn.drop, row.id, onPick)}
          >
            <Row row={row} />
          </JobRow>
        ))}
      </ul>
    </nav>
  );
}

/**
 * The frame's sidebar: the product's name, the search, the destinations, Working on or what the
 * search found, and the person's menu.
 */
export function Sidebar(props: SidebarProps) {
  const { product, navigation, workingOn, newApplication, search, person, onPick } = props;
  return (
    <div
      data-part="sidebar"
      className="flex h-full w-full flex-col border-e border-line bg-sunken text-ink"
    >
      <div data-part="brand" className="flex h-12 shrink-0 items-center gap-2 px-4">
        <span aria-hidden="true" className="brand-mark size-5 shrink-0" />
        <span className="min-w-0 flex-1 text-heading font-medium">{product}</span>
        <HideSidebarButton />
      </div>
      {search === undefined ? null : <SidebarSearchField search={search} />}
      <NavigationList navigation={navigation} onPick={onPick} />
      {searching(search) ? (
        <SearchResults
          menu={workingOn.menu}
          search={search}
          openId={workingOn.openId}
          onPick={onPick}
        />
      ) : (
        <>
          <WorkingOn workingOn={workingOn} newApplication={newApplication} onPick={onPick} />
          {props.settled === undefined ? null : (
            <SettledGroup
              settled={props.settled}
              menu={workingOn.menu}
              openId={workingOn.openId}
              onPick={onPick}
            />
          )}
        </>
      )}
      <div className="border-t border-line p-2">{person}</div>
    </div>
  );
}
