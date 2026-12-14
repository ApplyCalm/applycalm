// While a pane's edge is dragged, the tab stands down under a still picture of its page, as under
// the More menu (DESIGN.md, the browser pane). A native view lies over anything the app draws, so
// a drag that crossed it would lose the pointer, and the picture keeps the page in sight meanwhile.
import { useCallback, useEffect, useRef, useState } from "react";

/** The picture, at the size the page had on the screen when it was taken. */
export interface Still {
  readonly src: string;
  readonly width: number;
  readonly height: number;
  /** The tab on show when it was asked for. */
  readonly tab: string;
}

/**
 * A picture of the page, decoded so it draws at once, or none when the tab has none to give. It
 * may show what the person typed, so it stays in this page's memory and goes nowhere else.
 */
async function pictured(): Promise<Omit<Still, "tab"> | undefined> {
  const picture = await window.applycalm.pictureTab();
  if (picture === undefined) return undefined;
  const image = new Image();
  image.src = `data:image/png;base64,${picture}`;
  await image.decode();
  const scale = devicePixelRatio;
  return { src: image.src, width: image.naturalWidth / scale, height: image.naturalHeight / scale };
}

/** The picture, and whether the view stands down for it: while the drag goes on and it is there. */
export interface StillState {
  readonly still: Still | undefined;
  readonly away: boolean;
}

export const NO_STILL: StillState = { still: undefined, away: false };

/** The drag's picture came, so the view stands down under it. */
export const taken = (still: Still): StillState => ({ still, away: true });

/** The drag ended, so the view comes back, and the picture stays under it until it is placed. */
export const dragEnded = (state: StillState): StillState =>
  state.still === undefined ? NO_STILL : { still: state.still, away: false };

/**
 * The view was placed over the page. A placement sent before the picture came can answer while
 * the view stands down, and drops nothing, as the More menu's does (more-menu.ts).
 */
export const placedBack = (state: StillState): StillState => (state.away ? state : NO_STILL);

/**
 * The state while the tab shows `tab`. A picture of a page since left is dropped, and the view
 * comes back with it, as with no picture to show the view stays and follows the drag.
 */
export const onPage = (state: StillState, tab: string): StillState =>
  state.still === undefined || state.still.tab === tab ? state : NO_STILL;

export interface DragStill extends StillState {
  /** The view lies over the page again, so the picture under it is dropped. */
  readonly onPlaced: () => void;
}

/**
 * Used where the view lies over the page, so there is a page to picture. `tab` names the page it
 * shows, so a picture of a page since left is dropped, as the More menu's is.
 */
export function useDragStill(dragging: boolean, tab: string, onTrouble: () => void): DragStill {
  const [state, setState] = useState(NO_STILL);
  // Read when the picture is asked for, so a page left while it comes is not taken for this one.
  const shows = useRef(tab);
  useEffect(() => {
    shows.current = tab;
  }, [tab]);
  const shown = onPage(state, tab);
  if (shown !== state) setState(shown);
  useEffect(() => {
    if (!dragging) return undefined;
    let going = true;
    const take = async () => {
      const asked = shows.current;
      const picture = await pictured();
      // With no picture to show, the view stays and follows the drag.
      if (!going || picture === undefined) return;
      setState(taken({ ...picture, tab: asked }));
    };
    // A picture that failed shows as the browser's trouble, as one for the More menu does.
    take().catch(onTrouble);
    return () => {
      going = false;
      setState(dragEnded);
    };
  }, [dragging, onTrouble]);
  const onPlaced = useCallback(() => setState(placedBack), []);
  return { still: shown.still, away: shown.away, onPlaced };
}
