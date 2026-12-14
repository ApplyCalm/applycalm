import { createContext } from "react";

/**
 * Whether a window, such as Settings, covers the page. The browser's native view would paint
 * over the window, so it hides while this is true.
 */
export const CoveredContext = createContext(false);
