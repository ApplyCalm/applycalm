import { createContext, use, useCallback, useEffect, useState } from "react";
import { HOLD_MS, pressed } from "../workspace/more-menu.ts";

/**
 * Whether a window, such as Settings, covers the page. The browser's native view would paint
 * over the window, so it hides while this is true.
 */
export const CoveredContext = createContext(false);

export const CommandDismissed = createContext<((event: Event | undefined) => void) | undefined>(
  undefined,
);

// A command can open a different application. Keep the second press of a double
// click off its native page even when the frame that held the menu has gone.
export function useCommandCover() {
  const [press, setPress] = useState(0);
  useEffect(() => {
    if (press === 0) return undefined;
    const timer = setTimeout(() => setPress(0), HOLD_MS);
    return () => clearTimeout(timer);
  }, [press]);
  return {
    held: press !== 0,
    dismissed: (event: Event | undefined) => {
      if (pressed(event)) setPress((value) => value + 1);
    },
  };
}

/** Tells the Workspace that a dialog of its feed is open, until what this answers is called. */
export const DialogOpenContext = createContext<() => () => void>(() => () => undefined);

/** Whether a dialog of the feed is open, and how one says so. */
export function useOpenDialogs() {
  const [open, setOpen] = useState(0);
  const opens = useCallback(() => {
    setOpen((count) => count + 1);
    return () => setOpen((count) => count - 1);
  }, []);
  return { covered: open > 0, opens };
}

/** Stands in an open dialog of the feed, which the browser's native view would paint over. */
export function CoversPage() {
  const opens = use(DialogOpenContext);
  useEffect(() => opens(), [opens]);
  return null;
}
