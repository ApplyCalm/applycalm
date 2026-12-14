import { createContext } from "react";

/** Whether the person drags a pane's edge, so the tab stands down under a picture of its page. */
export interface PaneDrag {
  readonly dragging: boolean;
  readonly setDragging: (dragging: boolean) => void;
}

export const PaneDragContext = createContext<PaneDrag | undefined>(undefined);
