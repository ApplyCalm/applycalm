import type { LucideIcon } from "lucide-react";
import { FOCUS } from "../Button.tsx";
import { Icon } from "../Icon.tsx";
import { type Hue, PAGE_ICON } from "../page-icon.ts";

/** One destination of the navigation, with its name in the person's language. */
export interface NavigationItem {
  readonly id: string;
  readonly icon: LucideIcon;
  /** The colour of its icon, which no neighbour in the list shares. */
  readonly hue: Hue;
  readonly href: string;
  readonly name: string;
}

export interface Navigation {
  readonly name: string;
  readonly items: readonly NavigationItem[];
  /** The id of the item whose page shows, or undefined on a page of its own. */
  readonly current: string | undefined;
}

export const ITEM = `flex items-center gap-2 rounded-control px-2 ${FOCUS}`;

// A row's hairline is its bottom border: clear it on the open row and on the row above it.
export const NO_LINE_BY_OPEN_ROW =
  "[&:has(>[aria-current=page])]:border-transparent [&:has(+li>[aria-current=page])]:border-transparent";

interface NavigationListProps {
  readonly navigation: Navigation;
  /** Called when the person picks an item, so the sidebar shown over the panes can hide. */
  readonly onPick?: (() => void) | undefined;
}

/** A list of places to go, one of them current, as T3 Code's sidebar and its Settings list. */
export function NavigationList({ navigation, onPick }: NavigationListProps) {
  return (
    <nav aria-label={navigation.name} className="px-2">
      <ul className="flex flex-col gap-0.5">
        {navigation.items.map((item) => (
          <li key={item.id}>
            <a
              href={item.href}
              onClick={onPick}
              aria-current={item.id === navigation.current ? "page" : undefined}
              className={`${ITEM} min-h-8 py-1 text-body text-ink hover:bg-lit/60 aria-[current=page]:bg-lit aria-[current=page]:font-medium`}
            >
              <Icon icon={item.icon} className={PAGE_ICON[item.hue]} />
              {item.name}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
