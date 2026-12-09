import { createContext, type RefObject, useCallback, useContext } from "react";

/**
 * Set when the person confirms a reset of their own Codex. It lives above the checks, which a
 * reset of the path or the model starts again from nothing, page and all.
 */
export const ResetFocus = createContext<RefObject<boolean> | null>(null);

/**
 * A ref for the heading of the person's own Codex. Once a confirmed reset has taken its button
 * away (`gone`), the heading takes the focus the button had, so the keyboard keeps its place.
 */
export function useFocusAfterReset(gone: boolean) {
  const afterResetRef = useContext(ResetFocus);
  return useCallback(
    (heading: HTMLElement | null) => {
      if (heading === null || !gone || afterResetRef?.current !== true) return;
      afterResetRef.current = false;
      heading.focus();
    },
    [gone, afterResetRef],
  );
}
