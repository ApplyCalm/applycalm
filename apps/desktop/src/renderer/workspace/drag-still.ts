// While a pane's edge is dragged, the tab stands down under a still picture of its page, as under
// the More menu (DESIGN.md, the browser pane). A native view lies over anything the app draws, so
// a drag that crossed it would lose the pointer, and the picture keeps the page in sight meanwhile.
import { useCallback, useEffect, useState } from "react";

/** The picture, at the size the page had on the screen when it was taken. */
export interface Still {
  readonly src: string;
  readonly width: number;
  readonly height: number;
}

/**
 * A picture of the page, decoded so it draws at once, or none when the tab has none to give. It
 * may show what the person typed, so it stays in this page's memory and goes nowhere else.
 */
async function pictured(): Promise<Still | undefined> {
  const picture = await window.applycalm.pictureTab();
  if (picture === undefined) return undefined;
  const image = new Image();
  image.src = `data:image/png;base64,${picture}`;
  await image.decode();
  const scale = devicePixelRatio;
  return { src: image.src, width: image.naturalWidth / scale, height: image.naturalHeight / scale };
}

export interface DragStill {
  readonly still: Still | undefined;
  /** The view stands down while the drag goes on and its picture is there. */
  readonly away: boolean;
  /** The view lies over the page again, so the picture under it is dropped. */
  readonly onPlaced: () => void;
}

/** Used where the view lies over the page, so there is a page to picture. */
export function useDragStill(dragging: boolean, onTrouble: () => void): DragStill {
  const [still, setStill] = useState<Still>();
  const [away, setAway] = useState(false);
  useEffect(() => {
    if (!dragging) return undefined;
    let going = true;
    const take = async () => {
      const taken = await pictured();
      // With no picture to show, the view stays and follows the drag.
      if (!going || taken === undefined) return;
      setStill(taken);
      setAway(true);
    };
    // A picture that failed shows as the browser's trouble, as one for the More menu does.
    take().catch(onTrouble);
    return () => {
      going = false;
      setAway(false);
    };
  }, [dragging, onTrouble]);
  const onPlaced = useCallback(() => setStill(undefined), []);
  return { still, away, onPlaced };
}
