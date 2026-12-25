// The presses under an end at a usage limit. A press swaps the buttons, so a double click must not
// undo what its first press did, and the keys go to the button that takes the place of the pressed.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { HOLD_MS } from "./more-menu.ts";

/** The buttons that can take each other's place. */
export type LimitAct = "goOn" | "callOff" | "snooze" | "wake";

/** Whether `shown` changed within the longest gap of a double click. */
function useJustChanged(shown: string): boolean {
  const [read, setRead] = useState(shown);
  useEffect(() => {
    if (read === shown) return undefined;
    const timer = setTimeout(setRead, HOLD_MS, shown);
    return () => clearTimeout(timer);
  }, [read, shown]);
  return read !== shown;
}

/** Saves one press at a time under what is `shown`, and says when one was not saved. */
export function useLimitSaves(shown: string) {
  const row = useRef<HTMLDivElement>(null);
  const next = useRef<LimitAct>(undefined);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const moved = useJustChanged(shown);
  // After every render, as the button that follows comes once the page read the application again,
  // and before the feed gives a lost focus to the message box (feed-focus.ts).
  useLayoutEffect(() => {
    const acts = row.current?.querySelectorAll<HTMLElement>("[data-act]") ?? [];
    const to = [...acts].find((one) => one.dataset["act"] === next.current);
    if (to === undefined) return;
    next.current = undefined;
    // The pressed button took the focus with it. A person who went on elsewhere keeps their place.
    if (document.activeElement === document.body) to.focus({ preventScroll: true });
  });
  const save = async (step: () => Promise<LimitAct | undefined>, follows?: LimitAct) => {
    next.current = follows;
    setSaving(true);
    setFailed(false);
    try {
      next.current = await step();
    } catch (error) {
      console.error(error);
      next.current = undefined;
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };
  return { row, save, failed, off: saving || moved };
}
