import { Clock, FolderPlus, Pin, SquarePen, TriangleAlert } from "lucide-react";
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
import { type Folder, FolderGroup, shownRows } from "./FolderGroup.tsx";
import { measureEdges, useFade } from "./fade.ts";
import { ForkMark } from "./ForkMark.tsx";
import { HideSidebarButton } from "./Frame.tsx";
import { JobRow, type RowMenu } from "./JobRow.tsx";
import { type Navigation, NavigationList } from "./NavigationList.tsx";
import { RowName } from "./RowName.tsx";
import { type Settled, SettledGroup } from "./SettledGroup.tsx";
import { useShiftGuard } from "./shift-guard.ts";
import {
  SidebarSearchField,
  SearchResults,
  type SidebarSearch,
  searching,
} from "./SidebarSearch.tsx";
import { type Undo, UndoNotice } from "./UndoNotice.tsx";

/** What came of a menu's command, for a moment. */
export interface Said {
  readonly text: string;
  readonly failed: boolean;
}

/** One application in progress, as the sidebar lists it under Working on. */
interface WorkingRow {
  readonly pinned: boolean;
  readonly snoozed: boolean;
  /** The word for a row that holds news the person has not seen, which its dot stands for. */
  readonly unread?: string;
  /** The application this one is a fork of, in words. */
  readonly fork?: string;
  readonly id: string;
  readonly href: string;
  readonly role: string;
  /** When it last changed, already written in the person's language. */
  readonly when: string;
  readonly company: string;
  /** The mark of what it waits for. */
  readonly step: ReactNode;
  /** The mark of the agent at work on it, which a step the person has to take stands over. */
  readonly work?: ReactNode;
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
    /** The rows under each folder's name. A pinned or a snoozed row stands in none. */
    readonly folders?: readonly Folder<WorkingRow>[] | undefined;
    /** The button that makes a folder. A preview page has none. */
    readonly newFolder?: { readonly name: string; readonly onOpen: () => void } | undefined;
    /** The application open in the Workspace or beside the Applications list. */
    readonly openId: string | undefined;
    readonly drop?: RowDrop | undefined;
    readonly menu?: RowMenu;
  };
  /** What asks the person something, under Working on and over what a search found. */
  readonly asks?: ReactNode;
  /** The applications that wait for their turn, under Working on. */
  readonly waiting?: ReactNode;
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
  /** What tells of a newer version of the app, over the foot of the sidebar. */
  readonly update?: ReactNode;
  /** The person's menu, at the foot of the sidebar. */
  readonly person: ReactNode;
  /** The last change that can be undone, beside the person's menu while it can. */
  readonly undo?: Undo | undefined;
  /** What just came of a menu's command, which stands in the undo notice's place for a moment. */
  readonly said?: Said | undefined;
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
            className="me-0.5 size-1.5 shrink-0 rounded-full bg-link"
          />
        )}
        {row.pinned ? <Icon icon={Pin} className="text-ink-muted" /> : null}
        {row.snoozed ? <Icon icon={Clock} className="text-ink-muted" /> : null}
        <ForkMark words={row.fork} />
        <RowName id={row.id} name={row.role} className="font-medium text-ink" />
        {row.unread === undefined ? null : <span className="sr-only">{row.unread}</span>}
        <span className="min-w-5 shrink-0 text-end text-meta text-ink-muted tabular-nums group-hover:invisible group-focus-within:invisible">
          {row.when}
        </span>
      </span>
      {/* It stands empty too, so no row moves as a company, a step or a mark comes or goes. */}
      <span className="flex min-h-lh items-center gap-2">
        <CutText text={row.company} className="min-w-0 flex-1 text-ink-muted" />
        {row.step ?? row.work}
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
    onDrop: (event: DragEvent<HTMLLIElement>) => {
      handlers.onDrop?.(event);
      onPick?.();
    },
  };
}

type WorkingOnProps = Pick<SidebarProps, "workingOn" | "newApplication" | "onPick">;

/** Measures the list again when it shows another number of `rows` or of `lines` between them. */
function useMeasuredList(rows: number, lines: number) {
  const list = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    const element = list.current;
    if (element === null) return undefined;
    measureEdges(element);
    if (rows + lines === 0) return undefined;
    const observer = new ResizeObserver(() => measureEdges(element));
    observer.observe(element);
    return () => observer.disconnect();
  }, [lines, rows]);
  return list;
}

/** Pinned rows, the folders in the person's order, then snoozed rows, as T3 Code stacks them. */
function Foldered({
  workingOn,
  draw,
  onPick,
}: {
  readonly workingOn: SidebarProps["workingOn"];
  readonly draw: (row: WorkingRow) => ReactNode;
  readonly onPick: (() => void) | undefined;
}) {
  const { folders = [], rows, menu, openId } = workingOn;
  const held = new Set(folders.flatMap((folder) => folder.rows.map((row) => row.id)));
  const loose = rows.filter((row) => !held.has(row.id));
  const shelf = (shown: readonly WorkingRow[]) =>
    shown.length === 0 ? null : (
      <li>
        <ul className={ROWS}>{shown.map(draw)}</ul>
      </li>
    );
  return (
    <>
      {shelf(loose.filter((row) => !row.snoozed))}
      {folders.map((folder) => (
        <FolderGroup
          key={folder.id}
          folder={folder}
          menu={menu}
          onPick={onPick}
          openId={openId}
          draw={draw}
        />
      ))}
      {shelf(loose.filter((row) => row.snoozed))}
    </>
  );
}

const ROWS = "flex flex-col divide-y divide-line";

/** Draws a row of Working on, in a folder or out of one. */
const rowOf =
  ({ menu, openId, drop }: SidebarProps["workingOn"], onPick: (() => void) | undefined) =>
  (row: WorkingRow) => (
    <JobRow
      key={row.id}
      row={row}
      menu={menu}
      onPick={onPick}
      compact={false}
      aria-current={row.id === openId ? "page" : undefined}
      data-over={drop?.over === row.id ? "" : undefined}
      drop={rowDrop(drop, row.id, onPick)}
    >
      <Row row={row} />
    </JobRow>
  );

function NewButtons({
  newFolder,
  newApplication,
  onPick,
}: Omit<WorkingOnProps, "workingOn"> & Pick<WorkingOnProps["workingOn"], "newFolder">) {
  return (
    <div className="flex">
      {newFolder === undefined ? null : (
        <IconButton
          icon={FolderPlus}
          name={newFolder.name}
          aria-haspopup="dialog"
          onClick={newFolder.onOpen}
        />
      )}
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
  );
}

function WorkingOn({ workingOn, newApplication, onPick }: WorkingOnProps) {
  const labelId = useId();
  const { folders, openId, rows } = workingOn;
  const hidden = new Set(
    folders?.flatMap((folder) => {
      const shown = shownRows(folder, openId);
      return folder.rows.filter((row) => !shown.includes(row)).map((row) => row.id);
    }),
  );
  // Each folder has its heading, and an open one with no rows a line that says so.
  const empty = folders?.filter((folder) => folder.open && folder.rows.length === 0) ?? [];
  const list = useMeasuredList(
    rows.filter((row) => !hidden.has(row.id)).length,
    (folders?.length ?? 0) + empty.length,
  );
  useShiftGuard(list);
  const draw = rowOf(workingOn, onPick);
  return (
    <nav aria-labelledby={labelId} className="mt-5 flex min-h-26 grow basis-32 flex-col px-2">
      {/* The button stands beside the heading, so the list's name is the heading's words alone. */}
      <div className="flex h-8 items-center gap-2 ps-2">
        <p id={labelId} className="flex min-w-0 flex-1 gap-2 text-small font-medium text-ink-muted">
          <span>{workingOn.title}</span>
          {workingOn.rows.length === 0 ? null : (
            <span className="font-normal tabular-nums">{workingOn.count}</span>
          )}
        </p>
        <NewButtons
          newFolder={workingOn.newFolder}
          newApplication={newApplication}
          onPick={onPick}
        />
      </div>
      {rows.length === 0 && folders === undefined ? (
        <p className="px-2 py-1 text-small text-ink-muted">{workingOn.empty}</p>
      ) : null}
      {/* No scrollbar, as T3 Code's sidebar has none, so the rows keep the heading's width. */}
      <ul
        ref={list}
        onScroll={(event) => measureEdges(event.currentTarget)}
        className={`working-list flex min-h-0 flex-col overflow-y-auto [scrollbar-width:none] ${folders === undefined ? "divide-y divide-line" : ""}`}
      >
        {folders === undefined ? (
          rows.map(draw)
        ) : (
          <Foldered workingOn={workingOn} draw={draw} onPick={onPick} />
        )}
      </ul>
    </nav>
  );
}

function FootNotice({ said, undo }: Pick<SidebarProps, "said" | "undo">) {
  if (said !== undefined)
    return (
      <p
        data-part="said"
        className={`flex min-w-0 items-center gap-1 px-2 text-meta ${said.failed ? "text-danger" : "text-ink-muted"}`}
      >
        {said.failed ? <Icon icon={TriangleAlert} /> : null}
        <span className="truncate">{said.text}</span>
      </p>
    );
  return undo === undefined ? null : <UndoNotice undo={undo} />;
}

/**
 * What stands between the search and the foot. Its lists scroll by themselves, and it scrolls as one
 * where a low window has no room for the least of each, as T3 Code's sidebar does.
 */
function Middle({ children }: { readonly children: ReactNode }) {
  const part = useFade("parts");
  return (
    <div
      ref={part}
      data-part="sidebar-middle"
      onScroll={(event) => measureEdges(event.currentTarget)}
      className="working-list -mt-1 flex min-h-0 flex-1 flex-col overflow-y-auto pt-1 [scrollbar-width:none]"
    >
      {children}
    </div>
  );
}

/**
 * The frame's sidebar: the product's name, the search, the destinations, Working on or what the
 * search found, and the person's menu.
 */
export function Sidebar(props: SidebarProps) {
  const { product, navigation, workingOn, newApplication, search, person, onPick } = props;
  const notice = props.said !== undefined || props.undo !== undefined;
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
      <Middle>
        <NavigationList navigation={navigation} onPick={onPick} />
        {searching(search) ? (
          <>
            <div className="shrink-0 has-[section]:mt-5">{props.asks}</div>
            <SearchResults
              menu={workingOn.menu}
              search={search}
              openId={workingOn.openId}
              onPick={onPick}
            />
          </>
        ) : (
          <>
            <WorkingOn workingOn={workingOn} newApplication={newApplication} onPick={onPick} />
            {props.asks}
            {props.waiting}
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
      </Middle>
      {props.update}
      <div
        data-notice={notice ? "" : undefined}
        className="group/foot flex items-center border-t border-line p-2"
      >
        <div className="min-w-16 grow">{person}</div>
        <FootNotice said={props.said} undo={props.undo} />
      </div>
    </div>
  );
}
