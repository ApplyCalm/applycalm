// Like T3 Code's ProviderModelPicker, hide the mark before shortening the account name.
import { type RefObject, useCallback, useLayoutEffect, useRef, useState } from "react";

// scrollWidth and clientWidth round away a fraction of a pixel that can cost the last letter.
function clipped(name: Element): boolean {
  const text = document.createRange();
  text.selectNodeContents(name);
  return text.getBoundingClientRect().width > name.getBoundingClientRect().width;
}

// When the mark is hidden, include its width and gap before deciding it can come back.
function markFits(button: HTMLElement, room: HTMLElement, markWidth: { current: number }) {
  const mark = button.querySelector("[data-provider-mark]");
  const name = button.querySelector("bdi");
  if (mark === null || name === null) return true;
  const shown = mark.getClientRects().length > 0;
  if (shown) {
    const gap = Number.parseFloat(getComputedStyle(button).columnGap) || 0;
    markWidth.current = mark.getBoundingClientRect().width + gap;
  }
  const words = name.parentElement;
  // The model and effort can now truncate independently of the account name.
  if (
    words &&
    (words.scrollWidth > words.clientWidth ||
      [...words.querySelectorAll(".truncate")].some(clipped))
  )
    return false;
  const needed = button.getBoundingClientRect().width + (shown ? 0 : markWidth.current);
  return needed <= room.getBoundingClientRect().width;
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
