// The mouse, the wheel and the fingers over the picture of a page on the other computer, as
// `phone-side/live/fingers.ts` takes them.
import type { Finger, Fingers } from "@applycalm/core/phone-side/live/fingers";
import type { Point } from "@applycalm/core/phone-side/live/lie";
import { type PointerEvent, useRef, type WheelEvent } from "react";

/** Where the pointer is in the element that hears of it. Nothing drawn in it takes the pointer. */
const placeOf = ({ nativeEvent }: PointerEvent | WheelEvent): Point => ({
  x: nativeEvent.offsetX,
  y: nativeEvent.offsetY,
});

/** `lands` hears where a press began, before the page does. */
export function usePointer(fingers: Fingers, lands: (at: Point) => void) {
  const down = useRef(new Map<number, Finger>());
  const goes = (event: PointerEvent<HTMLElement>, lifted = false) => {
    const { pointerId: id } = event;
    if (lifted) down.current.delete(id);
    else down.current.set(id, { id, ...placeOf(event) });
    fingers.touches([...down.current.values()], event.timeStamp);
  };
  const isDown = ({ pointerId }: PointerEvent) => down.current.has(pointerId);
  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      lands(placeOf(event));
      goes(event);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (isDown(event)) goes(event);
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      if (isDown(event)) goes(event, true);
    },
    onPointerCancel: () => {
      down.current.clear();
      fingers.cancel();
    },
    onWheel: (event: WheelEvent) => {
      // Two fingers that spread on a trackpad come as this, and would else scroll the page.
      if (!event.ctrlKey) fingers.wheel(placeOf(event), { x: event.deltaX, y: event.deltaY });
    },
  };
}
