import { measureEdges } from "@applycalm/ui";
import { useLayoutEffect, useRef } from "react";

/** The menu's list, faded at an edge that hides rows, as the sidebar's list is. */
export function useFade() {
  const list = useRef<HTMLDivElement>(null);
  // Each render may bring other rows, and the window another height.
  useLayoutEffect(() => {
    const element = list.current;
    if (element === null) return undefined;
    const observer = new ResizeObserver(() => measureEdges(element));
    observer.observe(element);
    return () => observer.disconnect();
  });
  return list;
}
