import { CircleAlert, LoaderCircle, type LucideIcon } from "lucide-react";
import { useId } from "react";
import { FOCUS } from "../Button.tsx";
import { Icon } from "../Icon.tsx";
import { type Hue, PAGE_ICON } from "../page-icon.ts";

/** What a page has to say on its row: how much waits there, that work goes on, or a warning. */
export type NavigationSign = {
  /** The sign in the person's language, on hover and for a screen reader after the page's name. */
  readonly words: string;
} & (
  | {
      readonly kind: "count";
      readonly count: string;
      /** Where a press on the count itself leads, when it is not the row's own page. */
      readonly href?: string;
    }
  | { readonly kind: "works" }
  | { readonly kind: "warning" }
);

/** One destination of the navigation, with its name in the person's language. */
export interface NavigationItem {
  readonly id: string;
  readonly icon: LucideIcon;
  /** The colour of its icon, which no neighbour in the list shares. */
  readonly hue: Hue;
  readonly href: string;
  readonly name: string;
  /** Left out while the page has nothing to say. */
  readonly sign?: NavigationSign;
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

const COUNT =
  "grid h-5 min-w-5 place-items-center rounded-chip border bg-raised px-1 text-meta font-medium text-attention tabular-nums";

function Sign({ sign }: { readonly sign: NavigationSign }) {
  return (
    <span data-sign={sign.kind} aria-hidden="true" className="ms-auto flex shrink-0">
      {sign.kind === "count" ? (
        <span className={`${COUNT} border-line in-aria-[current=page]:border-line-strong`}>
          {sign.count}
        </span>
      ) : sign.kind === "works" ? (
        <Icon icon={LoaderCircle} className="animate-spin text-link motion-reduce:animate-none" />
      ) : (
        <Icon icon={CircleAlert} className="text-attention" />
      )}
    </span>
  );
}

interface CountLinkProps {
  readonly sign: Extract<NavigationSign, { readonly kind: "count" }>;
  readonly href: string;
  readonly current: boolean;
  readonly onPick: NavigationListProps["onPick"];
}

/** The count as a link of its own over the row's end, since one link can't stand in another. */
function CountLink({ sign, href, current, onPick }: CountLinkProps) {
  return (
    <a
      href={href}
      onClick={onPick}
      title={sign.words}
      aria-label={sign.words}
      data-sign={sign.kind}
      className={`absolute inset-y-0 end-0 flex min-w-9 items-center justify-end rounded-control pe-2 ps-1 ${FOCUS} hover:[&>span]:border-attention`}
    >
      <span className={`${COUNT} ${current ? "border-line-strong" : "border-line"}`}>
        {sign.count}
      </span>
    </a>
  );
}

/** One place to go. Its sign describes the link, so the link keeps the page's name as its own. */
function Item({
  item,
  current,
  onPick,
}: Pick<NavigationListProps, "onPick"> & {
  readonly item: NavigationItem;
  readonly current: boolean;
}) {
  const id = useId();
  const { sign } = item;
  const leads = sign?.kind === "count" ? sign.href : undefined;
  return (
    <li className="relative">
      <a
        href={item.href}
        onClick={onPick}
        title={sign?.words}
        aria-describedby={sign && id}
        aria-current={current ? "page" : undefined}
        className={`${ITEM} min-h-8 py-1 text-body text-ink hover:bg-lit/60 aria-[current=page]:bg-lit aria-[current=page]:font-medium ${leads === undefined ? "" : "pe-11"}`}
      >
        <Icon icon={item.icon} className={PAGE_ICON[item.hue]} />
        {item.name}
        {sign && leads === undefined ? <Sign sign={sign} /> : null}
      </a>
      {sign?.kind === "count" && leads !== undefined ? (
        <CountLink sign={sign} href={leads} current={current} onPick={onPick} />
      ) : null}
      {sign && (
        <span id={id} hidden>
          {sign.words}
        </span>
      )}
    </li>
  );
}

/** A list of places to go, one of them current, as T3 Code's sidebar and its Settings list. */
export function NavigationList({ navigation, onPick }: NavigationListProps) {
  return (
    <nav aria-label={navigation.name} className="px-2">
      <ul className="flex flex-col gap-0.5">
        {navigation.items.map((item) => (
          <Item
            key={item.id}
            item={item}
            current={item.id === navigation.current}
            onPick={onPick}
          />
        ))}
      </ul>
    </nav>
  );
}
