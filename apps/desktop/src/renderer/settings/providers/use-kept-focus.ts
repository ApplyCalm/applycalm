import { type FocusEvent, useLayoutEffect, useRef } from "react";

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
