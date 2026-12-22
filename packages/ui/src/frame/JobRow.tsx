import { Ellipsis } from "lucide-react";
import { type ComponentProps, useRef } from "react";
import { IconButton } from "../Button.tsx";
import { ITEM, NO_LINE_BY_OPEN_ROW } from "./NavigationList.tsx";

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
}

export function JobRow({ row, menu, onPick, compact, drop, children, ...link }: Props) {
  const anchor = useRef<HTMLAnchorElement>(null);
  const show = (target: HTMLElement | null = anchor.current) => {
    if (target) menu?.(row.id, target, onPick);
  };
  return (
    <li
      {...drop}
      className={`group relative py-0.5 ${NO_LINE_BY_OPEN_ROW}`}
      onContextMenu={(event) => {
        if (!menu) return;
        event.preventDefault();
        show();
      }}
      onKeyDown={(event) => {
        if (!menu || !(event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")))
          return;
        event.preventDefault();
        show(event.target instanceof HTMLButtonElement ? event.target : anchor.current);
      }}
    >
      <a
        {...link}
        ref={anchor}
        href={row.href}
        onClick={onPick}
        aria-haspopup={menu ? "dialog" : undefined}
        className={`${ITEM} ${compact ? "min-h-8" : "min-h-11"} group-hover:bg-lit aria-[current=page]:bg-accent-soft data-over:bg-lit data-over:ring-1 data-over:ring-accent`}
      >
        {children}
      </a>
      {menu ? (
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
