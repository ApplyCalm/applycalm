import { createContext } from "react";

/**
 * How often a notification asked for the address the page has already. Such a press moves nothing in
 * the bar, and the person may have gone on to something else on the page since.
 */
export const OpenedAgain = createContext(0);
