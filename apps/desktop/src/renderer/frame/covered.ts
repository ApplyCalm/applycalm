import { createContext, useEffect, useState } from "react";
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
