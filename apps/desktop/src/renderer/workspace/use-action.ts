// A button's action that can fail, and where the keyboard goes once the action took the button away.
import { useEffectEvent, useLayoutEffect, useRef, useState } from "react";

/**
 * Runs one action at a time, and says when it failed. `next` finds what takes the focus when the
 * button leaves the page with its action done, so the keyboard keeps its place.
 */
export function useAction(next: () => HTMLElement | null | undefined) {
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const pressed = useRef<Element>(null);
  const leaves = useEffectEvent(() => {
    // The button is still there now. A person who went on to another control keeps their place.
    if (pressed.current === null || document.activeElement !== pressed.current) return;
    // Once the page is drawn, and after the feed gave the focus to the message box (feed-focus.ts).
    queueMicrotask(() => next()?.focus());
  });
  useLayoutEffect(() => () => leaves(), []);
  const run = async (action: (() => Promise<void>) | undefined) => {
    if (action === undefined || state === "busy") return;
    pressed.current = document.activeElement;
    setState("busy");
    try {
      await action();
      setState("idle");
    } catch (error) {
      // The words beside the button say that nothing changed. The cause goes to the console.
      console.error(error);
      pressed.current = null;
      setState("failed");
    }
  };
  return { busy: state === "busy", failed: state === "failed", run };
}

/** The look of a button that is off for now. It keeps the focus, and a pointer on it says why. */
export const OFF =
  "aria-disabled:text-line-strong aria-disabled:hover:bg-transparent aria-disabled:cursor-default";

/** The heading of the last card of the feed that shows the CV, or the choice of one. */
export const lastCard = (card: "cv" | "fit"): HTMLElement | undefined =>
  [...document.querySelectorAll<HTMLElement>(`[data-card="${card}"]`)].at(-1);
