// Keeps the keyboard in the feed's column when the button it pressed goes away with its card.
import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import { COMPOSER_FIELD } from "./composer-send.ts";

/**
 * An answered card loses its buttons, and the browser then drops the focus on the page's start. The
 * message box takes it, as it does when Scroll to end goes. A press elsewhere leaves the focus alone.
 */
export function useFeedFocus(feed: RefObject<HTMLElement | null>): void {
  const held = useRef<Element>(undefined);
  useEffect(() => {
    const box = feed.current;
    if (box === null) return undefined;
    const take = ({ target }: FocusEvent) => {
      held.current = target instanceof Element ? target : undefined;
    };
    const leave = ({ target }: FocusEvent) =>
      queueMicrotask(() => {
        // A button that is switched off, or taken off the page, loses the focus too. It is kept.
        const goes =
          target instanceof Element && (!target.isConnected || target.matches(":disabled"));
        if (!goes && held.current === target) held.current = undefined;
      });
    box.addEventListener("focusin", take);
    box.addEventListener("focusout", leave);
    return () => {
      box.removeEventListener("focusin", take);
      box.removeEventListener("focusout", leave);
    };
  }, [feed]);
  useLayoutEffect(() => {
    const was = held.current;
    if (was === undefined || was.isConnected) return;
    held.current = undefined;
    if (document.activeElement === document.body)
      document.getElementById(COMPOSER_FIELD)?.focus({ preventScroll: true });
  });
}
