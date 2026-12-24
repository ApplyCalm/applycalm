// The popup of a menu a word of the message box opens, over the box and as wide as it, as T3 Code's
// ComposerCommandMenu. The field keeps the focus and names the row in hand to a screen reader.
import { type ReactNode, useEffect, useRef } from "react";
import { listed } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import type { ComposerMenu } from "./use-composer-menu.ts";

const POPUP =
  "absolute inset-x-0 bottom-full z-40 mb-1 flex max-h-72 flex-col rounded-card border border-line bg-raised p-1 text-ink shadow-menu";
const ITEM =
  "group/row flex min-h-9 scroll-mt-8 cursor-pointer gap-2 rounded-control px-2 py-1.5 text-body aria-selected:bg-lit";

interface MenuPopupProps<O> {
  readonly menu: ComposerMenu<O>;
  readonly part: string;
  /** The list's name for a screen reader, or without one the titles of its groups. */
  readonly label?: string;
  /** The title over each group, for a list that would not say what it is for. */
  readonly titleOf?: (option: O) => string;
  /** What the menu says when it has no row. */
  readonly none: string;
  /** What the menu says under its rows. */
  readonly note?: string | undefined;
  /** How a row's parts stand on its line. */
  readonly align: "items-baseline" | "items-center";
  readonly children: (option: O) => ReactNode;
}

type RowProps<O> = Pick<MenuPopupProps<O>, "menu" | "align" | "children">;

function Option<O>({ menu, option, align, children }: RowProps<O> & { readonly option: O }) {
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

/** The rows under the title of each group, which stays in view while its rows scroll by. */
function Groups<O>({ groups, ...row }: RowProps<O> & { readonly groups: Map<string, O[]> }) {
  return [...groups].map(([title, options]) => (
    <div key={title} role="group" aria-label={title}>
      <p
        aria-hidden
        data-part="menu-title"
        className="sticky top-0 bg-raised px-2 py-1.5 text-small text-ink-muted"
      >
        {title}
      </p>
      {options.map((option) => (
        <Option key={row.menu.keyOf(option)} {...row} option={option} />
      ))}
    </div>
  ));
}

export function MenuPopup<O>({ part, label, titleOf, none, note, ...row }: MenuPopupProps<O>) {
  const language = useLanguage();
  const { menu } = row;
  const says = menu.open && menu.options.length === 0;
  const groups = titleOf && Map.groupBy(menu.options, titleOf);
  const listName = label ?? listed([...(groups?.keys() ?? [])], language);
  const line = "px-2 py-1.5 text-small text-ink-muted";
  return (
    <>
      {/* The region is there before its words, so a screen reader says them when they come. */}
      <p aria-live="polite" className="sr-only">
        {says ? none : null}
        {menu.open ? note : null}
      </p>
      {menu.open ? (
        // A press here leaves the keys with the field.
        <div data-part={part} className={POPUP} onMouseDown={(event) => event.preventDefault()}>
          {says ? (
            <p aria-hidden className={line}>
              {none}
            </p>
          ) : (
            <div
              role="listbox"
              id={menu.list}
              aria-label={listName}
              className="min-h-0 overflow-y-auto"
            >
              {groups ? (
                <Groups groups={groups} {...row} />
              ) : (
                menu.options.map((option) => (
                  <Option key={menu.keyOf(option)} {...row} option={option} />
                ))
              )}
            </div>
          )}
          {note === undefined ? null : (
            <p aria-hidden data-part="menu-note" className={`mt-1 border-t border-line ${line}`}>
              {note}
            </p>
          )}
        </div>
      ) : null}
    </>
  );
}
