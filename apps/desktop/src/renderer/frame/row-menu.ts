import { createContext } from "react";

/** Opens the sidebar's menu of the row or the folder `id` at `anchor`, from the page it is on. */
export const RowMenuContext = createContext<
  ((id: string, anchor: HTMLElement) => void) | undefined
>(undefined);
