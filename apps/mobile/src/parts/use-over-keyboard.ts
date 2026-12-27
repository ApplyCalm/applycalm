import { use, useEffect, useMemo, useRef } from "react";
import { OverKeyboard, type Shown } from "./Page.tsx";

/**
 * While the person types in a field of `part`, the page keeps that part over the keyboard. The
 * component with the field calls `useEndOfTyping`.
 */
export function useOverKeyboard() {
  const part = useRef<Shown>(null);
  const typed = use(OverKeyboard);
  return useMemo(
    () => ({
      part,
      onLayout: () => typed.changed(part),
      /** Moves the page to the part, for what it has to say. */
      brings: () => typed.brings(part),
      typing: { onFocus: () => typed.typesIn(part), onBlur: () => typed.left(part) },
    }),
    [typed],
  );
}

export type Typing = ReturnType<typeof useOverKeyboard>["typing"];

/** Ends the typing with the component that has the field. A field that goes tells of no blur. */
export function useEndOfTyping({ onBlur }: Typing) {
  useEffect(() => onBlur, [onBlur]);
}
