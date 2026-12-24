import { Ellipsis } from "lucide-react";
import { type ComponentProps, type ReactNode, use, useRef } from "react";
import { IconButton } from "../Button.tsx";
import { ITEM, NO_LINE_BY_OPEN_ROW } from "./NavigationList.tsx";
import { RenamingContext } from "./RowName.tsx";

export type RowMenu = (id: string, anchor: HTMLElement, picked: (() => void) | undefined) => void;

interface Props extends ComponentProps<"a"> {
  readonly row: { readonly id: string; readonly href: string; readonly menuName: string };
  readonly menu: RowMenu | undefined;
  readonly onPick: (() => void) | undefined;
  readonly drop?: Pick<
    ComponentProps<"li">,
    "onDragEnter" | "onDragOver" | "onDragLeave" | "onDrop"
  >;
  readonly compact: boolean;
  /** The buttons of a row that has more than its menu, which stand on it beside its link. */
  readonly controls?: ReactNode;
}

const ROW = `${ITEM} group-hover:bg-lit/60 aria-[current=page]:bg-lit data-over:bg-lit data-over:ring-1 data-over:ring-accent`;

/** One application of the sidebar. While it is renamed its name is a field, so nothing links. */
export function JobRow({ row, menu, onPick, compact, drop, controls, children, ...link }: Props) {
  const anchor = useRef<HTMLAnchorElement>(null);
  const renaming = use(RenamingContext);
  const renamed = renaming?.id === row.id;
  const opens = renamed ? undefined : menu;
  const show = (target: HTMLElement | null = anchor.current) => {
    if (target) opens?.(row.id, target, onPick);
  };
  const className = `${ROW} ${compact ? "min-h-8" : "min-h-11"}`;
  return (
    <li
      {...drop}
      className={`group relative py-0.5 ${NO_LINE_BY_OPEN_ROW}`}
      onContextMenu={(event) => {
        if (!opens) return;
        event.preventDefault();
        show();
      }}
      onKeyDown={(event) => {
        if (event.key === "F2" && renaming && event.target === anchor.current) {
          event.preventDefault();
          renaming.onStart(row.id);
        }
        if (!opens || !(event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")))
          return;
        event.preventDefault();
        show(event.target instanceof HTMLButtonElement ? event.target : anchor.current);
      }}
    >
      {renamed ? (
        <div aria-current={link["aria-current"]} className={className}>
          {children}
        </div>
      ) : (
        <a
          {...link}
          ref={anchor}
          href={row.href}
          onClick={onPick}
          aria-haspopup={menu ? "dialog" : undefined}
          className={className}
        >
          {children}
        </a>
      )}
      {renamed ? null : controls}
      {opens ? (
        <IconButton
          name={row.menuName}
          icon={Ellipsis}
          size="small"
          aria-haspopup="dialog"
          onClick={(event) => show(event.currentTarget)}
          className="pointer-events-none absolute end-2 top-1.5 opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100"
        />
      ) : null}
    </li>
  );
}
