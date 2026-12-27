import {
  ChevronDown,
  ChevronRight,
  Ellipsis,
  Folder as Closed,
  FolderOpen,
  SquarePen,
} from "lucide-react";
import { type ReactNode, useId, useRef } from "react";
import { FOCUS, IconButton } from "../Button.tsx";
import { CutText } from "../CutText.tsx";
import { Icon } from "../Icon.tsx";
import type { RowMenu } from "./JobRow.tsx";
import { ITEM } from "./NavigationList.tsx";

/** A named group of applications in Working on, as T3 Code's sidebar groups threads by project. */
export interface Folder<R extends { readonly id: string }> {
  readonly id: string;
  readonly name: string;
  readonly count: string;
  readonly rows: readonly R[];
  readonly open: boolean;
  readonly onOpen: (open: boolean) => void;
  /** Said in place of the rows of an open folder that has none. */
  readonly empty: string;
  /** Where that line leads, if anywhere. */
  readonly emptyHref?: string | undefined;
  /** What goes on in the folder itself, said while it is open too. */
  readonly doing?: ReactNode;
  /** What a row folded away asks of the person. */
  readonly waiting: ReactNode;
  /** What the person can do with a folder they named. */
  readonly actions?:
    | {
        readonly newName: string;
        readonly onNew: () => void;
        readonly menuName: string;
        readonly menuId: string;
      }
    | undefined;
}

interface FolderGroupProps<R extends { readonly id: string }> {
  readonly folder: Folder<R>;
  readonly menu: RowMenu | undefined;
  readonly onPick: (() => void) | undefined;
  readonly openId: string | undefined;
  readonly draw: (row: R) => ReactNode;
}

const SHOWN_ON_HOVER =
  "pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-has-focus-visible:pointer-events-auto group-has-focus-visible:opacity-100";

/** The rows a folder shows: all of them open, and folded only the application the person reads. */
export function shownRows<R extends { readonly id: string }>(
  { open, rows }: Pick<Folder<R>, "open" | "rows">,
  openId: string | undefined,
): readonly R[] {
  return open ? rows : rows.filter((row) => row.id === openId);
}

function FolderActions({
  actions,
  show,
  onPick,
}: {
  readonly actions: NonNullable<Folder<{ readonly id: string }>["actions"]>;
  readonly show: (target: HTMLElement) => void;
  readonly onPick: (() => void) | undefined;
}) {
  return (
    <span className={`absolute end-2 top-1.5 flex gap-1 ${SHOWN_ON_HOVER}`}>
      <IconButton
        name={actions.newName}
        icon={SquarePen}
        size="small"
        onClick={() => {
          actions.onNew();
          onPick?.();
        }}
      />
      <IconButton
        name={actions.menuName}
        icon={Ellipsis}
        size="small"
        aria-haspopup="dialog"
        onClick={(event) => show(event.currentTarget)}
      />
    </span>
  );
}

interface HeadingProps {
  readonly folder: Folder<{ readonly id: string }>;
  /** The id of the list it folds. */
  readonly list: string;
  readonly menu: RowMenu | undefined;
  readonly onPick: (() => void) | undefined;
}

function Heading({ folder, list, menu, onPick }: HeadingProps) {
  const { actions, name, open } = folder;
  const heading = useRef<HTMLButtonElement>(null);
  const show = (target: HTMLElement | null) => {
    if (actions && target) menu?.(actions.menuId, target, onPick);
  };
  return (
    <div
      data-part="folder-heading"
      className="group relative"
      onContextMenu={(event) => {
        if (!actions) return;
        event.preventDefault();
        show(heading.current);
      }}
      onKeyDown={(event) => {
        if (!actions || !(event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")))
          return;
        event.preventDefault();
        show(event.target instanceof HTMLButtonElement ? event.target : heading.current);
      }}
    >
      <button
        ref={heading}
        type="button"
        title={name}
        aria-expanded={open}
        aria-controls={list}
        onClick={() => folder.onOpen(!open)}
        className={`${ITEM} h-8 w-full text-small font-medium text-ink-muted group-hover:bg-line`}
      >
        <Icon icon={open ? FolderOpen : Closed} />
        <CutText text={name} className="min-w-0 flex-1 text-start" />
        {/* The folder's own buttons stand here while the pointer or the keys are on it. */}
        <span
          className={`flex shrink-0 items-center gap-2 ${actions ? "group-hover:opacity-0 group-has-focus-visible:opacity-0" : ""}`}
        >
          {folder.doing}
          {open ? null : folder.waiting}
          {open ? null : <span className="font-normal tabular-nums">{folder.count}</span>}
          <Icon icon={open ? ChevronDown : ChevronRight} pointing={!open} />
        </span>
      </button>
      {actions ? <FolderActions actions={actions} show={show} onPick={onPick} /> : null}
    </div>
  );
}

/** A folder's heading, which folds its rows, over them. */
export function FolderGroup<R extends { readonly id: string }>(props: FolderGroupProps<R>) {
  const { folder, menu, onPick, openId, draw } = props;
  const list = useId();
  const rows = shownRows(folder, openId);
  return (
    <li data-part="folder" className="py-0.5">
      <Heading folder={folder} list={list} menu={menu} onPick={onPick} />
      {folder.open && rows.length === 0 ? (
        <p id={list} className="ps-8 pe-2 pb-1 text-small text-ink-muted">
          {folder.emptyHref === undefined ? (
            folder.empty
          ) : (
            <a
              href={folder.emptyHref}
              onClick={onPick}
              className={`rounded-chip text-link underline ${FOCUS}`}
            >
              {folder.empty}
            </a>
          )}
        </p>
      ) : (
        <ul
          id={list}
          hidden={rows.length === 0}
          className="flex flex-col divide-y divide-line ps-6 [&[hidden]]:hidden"
        >
          {rows.map(draw)}
        </ul>
      )}
    </li>
  );
}
