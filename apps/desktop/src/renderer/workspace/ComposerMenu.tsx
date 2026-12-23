// The popup of a menu a word of the message box opens, over the box and as wide as it, as T3 Code's
// ComposerCommandMenu. The field keeps the focus and names the row in hand to a screen reader.
import { type ReactNode, useEffect, useRef } from "react";
import type { ComposerMenu } from "./use-composer-menu.ts";

const POPUP =
  "absolute inset-x-0 bottom-full z-40 mb-1 flex max-h-72 flex-col rounded-card border border-line bg-raised p-1 text-ink shadow-menu";
const ITEM =
  "group/row flex min-h-9 cursor-pointer gap-2 rounded-control px-2 py-1.5 text-body aria-selected:bg-lit";

interface MenuPopupProps<O> {
  readonly menu: ComposerMenu<O>;
  readonly part: string;
  /** The list's name for a screen reader. */
  readonly label: string;
  /** Whether the name also stands over the list, for a list that would not say what it is for. */
  readonly titled?: boolean;
  /** What the menu says when it has no row. */
  readonly none: string;
  /** How a row's parts stand on its line. */
  readonly align: "items-baseline" | "items-center";
  readonly children: (option: O) => ReactNode;
}

function Option<O>({
  menu,
  option,
  align,
  children,
}: Omit<MenuPopupProps<O>, "part" | "label" | "titled" | "none"> & { readonly option: O }) {
  const row = useRef<HTMLDivElement>(null);
  const selected = option === menu.active;
  const reached = selected && menu.byKey;
  useEffect(() => {
    if (reached) row.current?.scrollIntoView({ block: "nearest" });
  }, [reached]);
  return (
    <div
      ref={row}
      role="option"
      id={menu.idOf(option)}
      aria-selected={selected}
      className={`${ITEM} ${align}`}
      onPointerMove={() => menu.point(option)}
      onClick={() => menu.pick(option)}
    >
      {children(option)}
    </div>
  );
}

export function MenuPopup<O>({ part, label, titled, none, ...row }: MenuPopupProps<O>) {
  const { menu } = row;
  const says = menu.open && menu.options.length === 0;
  return (
    <>
      {/* The region is there before its words, so a screen reader says them when they come. */}
      <p aria-live="polite" className="sr-only">
        {says ? none : null}
      </p>
      {menu.open ? (
        // A press here leaves the keys with the field.
        <div data-part={part} className={POPUP} onMouseDown={(event) => event.preventDefault()}>
          {titled ? (
            <p aria-hidden data-part="menu-title" className="px-2 py-1.5 text-small text-ink-muted">
              {label}
            </p>
          ) : null}
          {says ? (
            <p aria-hidden className="px-2 py-1.5 text-small text-ink-muted">
              {none}
            </p>
          ) : (
            <div
              role="listbox"
              id={menu.list}
              aria-label={label}
              className="min-h-0 overflow-y-auto"
            >
              {menu.options.map((option) => (
                <Option key={menu.keyOf(option)} {...row} option={option} />
              ))}
            </div>
          )}
        </div>
      ) : null}
    </>
  );
}
