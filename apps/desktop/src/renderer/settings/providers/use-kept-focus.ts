import { type FocusEvent, type RefObject, useEffect, useLayoutEffect, useRef } from "react";

/**
 * Keeps the keyboard's place in a part whose buttons come and go. When the button that had the focus
 * is taken away, the focus moves to the words beside it.
 */
export function useKeptFocus() {
  const words = useRef<HTMLDivElement>(null);
  const held = useRef(false);
  useLayoutEffect(() => {
    if (held.current && document.activeElement === document.body)
      words.current?.focus({ preventScroll: true });
  });
  return {
    words,
    part: {
      onFocus: () => {
        held.current = true;
      },
      onBlur: (event: FocusEvent) => {
        if (event.relatedTarget) held.current = false;
      },
    },
  };
}

/**
 * The same around rows that draw themselves again: when the one that had the focus is taken away
 * and nothing in it took the focus, the focus moves to `heading`.
 */
export function useRowsFocus(heading: RefObject<HTMLElement | null> | undefined) {
  const rows = useRef<HTMLDivElement>(null);
  const focused = useRef<Element>(undefined);
  useEffect(() => {
    if (!rows.current) return undefined;
    const watch = new MutationObserver(() => {
      if (!focused.current || focused.current.isConnected) return;
      focused.current = undefined;
      if (document.activeElement === document.body)
        heading?.current?.focus({ preventScroll: true });
    });
    watch.observe(rows.current, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [heading]);
  return {
    ref: rows,
    onFocus: (event: FocusEvent) => {
      focused.current = event.target;
    },
    // The window can lose the focus with the row in place. React tells of no blur by a removal.
    onBlur: () => {
      if (document.hasFocus()) focused.current = undefined;
    },
  };
}
