// The fade of a list or a part at an edge that hides what goes on past it, which the style draws.
import { useLayoutEffect, useRef } from "react";

/** Marks how far a list's rows run past each edge, which the style's fades follow. */
export function measureEdges(list: HTMLElement) {
  const room = list.scrollHeight - list.clientHeight;
  const above = Math.max(0, Math.min(list.scrollTop, room));
  list.toggleAttribute("data-scrollable", room > 0);
  list.style.setProperty("--above", `${above}px`);
  list.style.setProperty("--below", `${room - above}px`);
}

/**
 * Measures the part the ref is given to after each draw and as it gets another height. One that holds
 * `parts` that draw by themselves follows their heights too.
 */
export function useFade<T extends HTMLElement = HTMLDivElement>(holds?: "parts") {
  const part = useRef<T>(null);
  // Each render may bring other rows.
  useLayoutEffect(() => {
    const element = part.current;
    if (element === null) return undefined;
    const observer = new ResizeObserver(() => measureEdges(element));
    observer.observe(element);
    if (holds === "parts") for (const one of element.children) observer.observe(one);
    return () => observer.disconnect();
  });
  return part;
}
