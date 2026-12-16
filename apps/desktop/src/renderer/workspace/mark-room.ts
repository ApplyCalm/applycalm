// Like T3 Code's ProviderModelPicker, hide the mark before shortening the account name.
import { type RefObject, useCallback, useLayoutEffect, useRef, useState } from "react";

const cut = (part: Element | null) =>
  part === null ? 0 : Math.max(0, part.scrollWidth - part.clientWidth);

// Add back the space taken by clipped text and the hidden mark so the two layouts agree.
function markFits(button: HTMLElement, room: HTMLElement, markWidth: { current: number }) {
  const mark = button.querySelector("[data-provider-mark]");
  const name = button.querySelector("bdi");
  if (mark === null || name === null) return true;
  const shown = mark.getClientRects().length > 0;
  if (shown) {
    const gap = Number.parseFloat(getComputedStyle(button).columnGap) || 0;
    markWidth.current = mark.getBoundingClientRect().width + gap;
  }
  const natural =
    button.getBoundingClientRect().width +
    cut(name) +
    cut(name.parentElement) +
    (shown ? 0 : markWidth.current);
  return natural <= room.getBoundingClientRect().width;
}

export function useMarkFits(trigger: RefObject<HTMLElement | null>): boolean {
  const [fits, setFits] = useState(true);
  const markWidth = useRef(0);
  const measure = useCallback(() => {
    const button = trigger.current;
    const room = button?.parentElement;
    if (button == null || room == null) return;
    setFits(markFits(button, room, markWidth));
  }, [trigger]);
  // The agent's words change with each pick, so each render measures them again.
  useLayoutEffect(measure);
  useLayoutEffect(() => {
    const button = trigger.current;
    const room = button?.parentElement;
    if (button == null || room == null) return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(button);
    observer.observe(room);
    document.fonts.addEventListener("loadingdone", measure);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener("loadingdone", measure);
    };
  }, [trigger, measure]);
  return fits;
}
