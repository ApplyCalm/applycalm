import { type ComponentRef, useRef, useState } from "react";
import type { ScrollView } from "react-native";
import { kept } from "./zoom.ts";

export interface Point {
  readonly x: number;
  readonly y: number;
}

type Scroller = ComponentRef<typeof ScrollView>;

/** The zoom of the pages and where they stand, in two scroll views: along the line and down. */
export function useZoom() {
  const along = useRef<Scroller>(null);
  const down = useRef<Scroller>(null);
  const [zoom, setZoom] = useState(1);
  const [top, setTop] = useState(0);
  const offsetRef = useRef<Point>({ x: 0, y: 0 });
  /** Where the pages go once they have their new size. */
  const nextRef = useRef<Point>(undefined);

  const zoomTo = (next: number, focus: Point) => {
    const by = next / zoom;
    const { x, y } = offsetRef.current;
    nextRef.current = { x: kept(x, focus.x, by), y: kept(y, focus.y, by) };
    setZoom(next);
  };
  const settle = () => {
    const next = nextRef.current;
    if (next === undefined) return;
    nextRef.current = undefined;
    along.current?.scrollTo({ x: next.x, animated: false });
    down.current?.scrollTo({ y: next.y, animated: false });
  };
  const moved = (to: Partial<Point>) => {
    offsetRef.current = { ...offsetRef.current, ...to };
    if (to.y !== undefined) setTop(to.y);
  };
  return { zoom, zoomTo, top, moved, settle, along, down };
}
