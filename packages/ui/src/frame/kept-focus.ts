import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";

interface Places {
  /** The sidebar beside the panes in a wide window. */
  readonly docked: RefObject<HTMLElement | null>;
  /** The sidebar over the panes in a narrow one. */
  readonly overlay: RefObject<HTMLElement | null>;
}

export function focusShowButton(): void {
  document.querySelector<HTMLElement>("[data-part=sidebar-button]")?.focus();
}

const linksIn = (side: Element | null, href: string | null) =>
  [...(side?.querySelectorAll("a") ?? [])].filter((link) => link.getAttribute("href") === href);

/** The docked sidebar's own `lost` link, else the open page's, else its first. */
function linkFor(docked: HTMLElement, lost: Element): HTMLElement | undefined {
  // Several links can lead to one page, and both sidebars draw them in the same order.
  const href = lost.getAttribute("href");
  const at = linksIn(lost.closest("[data-overlay]"), href).findIndex((link) => link === lost);
  const same = at === -1 ? undefined : linksIn(docked, href)[at];
  // A folded group keeps its links in the page, where nobody sees them.
  const links = [...docked.querySelectorAll("a")].filter((link) => link.checkVisibility());
  return (
    links.find((link) => link === same) ??
    links.find((link) => link.matches("[aria-current=page]")) ??
    links[0]
  );
}

/**
 * What had the keyboard last in a part of the frame that a resize can hide. The browser takes the
 * focus from a part as it hides, so a part that still shows as it loses the focus lost it to the
 * person.
 */
function useHeld({ docked, overlay }: Places): RefObject<Element | undefined> {
  const held = useRef<Element>(undefined);
  useEffect(() => {
    const over = new AbortController();
    const came = ({ target }: FocusEvent) => {
      const inFrame =
        target instanceof Element &&
        (docked.current?.contains(target) === true ||
          overlay.current?.contains(target) === true ||
          target.matches("[data-part=sidebar-button]"));
      held.current = inFrame ? target : undefined;
    };
    const went = ({ target }: FocusEvent) => {
      // Another window in front leaves the focus where it was in this one.
      if (
        target instanceof Element &&
        target !== document.activeElement &&
        target.checkVisibility()
      )
        held.current = undefined;
    };
    // No event tells of a part that leaves the page with the focus, such as a removed row. A
    // resize has moved the focus on by the time this hears of what it took out.
    const leaves = new MutationObserver(() => {
      if (held.current?.isConnected === false) held.current = undefined;
    });
    leaves.observe(document.body, { childList: true, subtree: true });
    document.addEventListener("focusin", came, over);
    document.addEventListener("focusout", went, over);
    return () => {
      over.abort();
      leaves.disconnect();
    };
  }, [docked, overlay]);
  return held;
}

/**
 * Keeps the keyboard on a part that shows as the window's width swaps one sidebar for the other:
 * on the same link of the docked sidebar, or on the button that brings the hidden one back.
 */
export function useKeptFocus(places: Places, wide: boolean, open: boolean): void {
  const heldRef = useHeld(places);
  const { docked } = places;
  const beside = useRef(open);
  useLayoutEffect(() => {
    // The person showed or hid the docked sidebar, so no resize took the focus from its part.
    if (beside.current !== open) heldRef.current = undefined;
    beside.current = open;
  });
  useLayoutEffect(() => {
    const lost = heldRef.current;
    if (lost === undefined || (lost.isConnected && lost.checkVisibility())) return;
    // Code can move the focus while another window is in front, and then no event tells of it.
    if (document.activeElement !== document.body && document.activeElement !== lost) {
      heldRef.current = undefined;
      return;
    }
    const link =
      wide && beside.current && docked.current !== null ? linkFor(docked.current, lost) : undefined;
    if (link === undefined) focusShowButton();
    else link.focus();
    heldRef.current = document.activeElement ?? undefined;
  }, [wide, docked, heldRef]);
}
